using System.Security.Claims;
using CrTracking.Api.Data;
using CrTracking.Api.Models;
using CrTracking.Api.Services;
using Dapper;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CrTracking.Api.Controllers;

[ApiController]
[Route("api")]
[Authorize]
public sealed class DocumentsController(
    IDbConnectionFactory dbFactory,
    IFileStorageService fileStorage,
    AuditService auditService) : ControllerBase
{
    [HttpPost("crs/{crId}/documents/{category}")]
    [RequestSizeLimit(104_857_600)] // 100 MB per multi-file batch
    public async Task<ActionResult<List<DocumentAttachmentDto>>> Upload(
        string crId,
        string category,
        [FromForm] List<IFormFile> files)
    {
        if (!DocumentCategories.IsValid(category))
        {
            return BadRequest(new { message = $"Invalid document category '{category}'." });
        }

        var role = User.FindFirstValue(ClaimTypes.Role);
        var actorId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        var actorName = User.FindFirstValue(ClaimTypes.Name);

        // Enforce strict upload RBAC
        if (role == AppRoles.Team)
        {
            return Forbid();
        }
        if (role == AppRoles.QA && !DocumentCategories.IsQaUploadable(category))
        {
            return StatusCode(StatusCodes.Status403Forbidden,
                new { message = "QA role is only permitted to upload Test Cases and Remarks attachments." });
        }
        if (!AppRoles.CanUploadAllDocuments(role) && !AppRoles.CanUploadQaDocuments(role))
        {
            return Forbid();
        }

        if (files is null || files.Count == 0)
        {
            return BadRequest(new { message = "Please attach at least one file." });
        }

        foreach (var f in files)
        {
            if (f.Length == 0)
            {
                return BadRequest(new { message = $"File '{f.FileName}' is empty." });
            }
            if (f.Length > fileStorage.MaxFileSizeBytes)
            {
                return BadRequest(new
                {
                    message = $"File '{f.FileName}' exceeds maximum allowed size of {fileStorage.MaxFileSizeBytes / (1024 * 1024)} MB."
                });
            }
        }

        await using var conn = dbFactory.CreateConnection();
        var cr = await conn.QueryFirstOrDefaultAsync<ChangeRequestEntity>(
            "SELECT * FROM change_requests WHERE id = @Id", new { Id = crId });

        if (cr is null) return NotFound(new { message = "Change Request not found." });

        var currentMaxVersion = await conn.ExecuteScalarAsync<int?>(
            "SELECT MAX(version_number) FROM documents WHERE cr_id = @CrId AND category = @Category",
            new { CrId = crId, Category = category }) ?? 0;

        var uploaded = new List<DocumentAttachmentDto>();

        foreach (var file in files)
        {
            currentMaxVersion++;
            var safeDisplayName = Path.GetFileName(file.FileName);
            await using var stream = file.OpenReadStream();
            var relativePath = await fileStorage.SaveStreamAsync(crId, safeDisplayName, stream);

            var now = DateTime.UtcNow;
            var doc = new DocumentEntity
            {
                Id = $"doc-{Guid.NewGuid()}",
                CrId = crId,
                Category = category,
                VersionNumber = currentMaxVersion,
                FileName = safeDisplayName,
                StoredRelativePath = relativePath,
                MimeType = string.IsNullOrWhiteSpace(file.ContentType)
                    ? InferMimeType(safeDisplayName)
                    : file.ContentType,
                Size = file.Length,
                UploadedByUserId = actorId,
                UploadedByUsername = actorName,
                UploadedAt = now
            };

            await conn.ExecuteAsync(
                """
                INSERT INTO documents (
                    id, cr_id, category, version_number, file_name, stored_relative_path,
                    mime_type, size, uploaded_by_user_id, uploaded_at
                ) VALUES (
                    @Id, @CrId, @Category, @VersionNumber, @FileName, @StoredRelativePath,
                    @MimeType, @Size, @UploadedByUserId, @UploadedAt
                )
                """,
                doc);

            uploaded.Add(ChangeRequestsController.MapDocDto(doc));
        }

        await conn.ExecuteAsync(
            "UPDATE change_requests SET updated_by_user_id = @ActorId, updated_at = @Now WHERE id = @CrId",
            new { ActorId = actorId, Now = DateTime.UtcNow, CrId = crId });

        await auditService.LogAsync("Document", crId, "UploadDocument", actorId,
            $"Uploaded {files.Count} file(s) to '{category}' on CR '{cr.Code}'.");

        var allForCategory = (await conn.QueryAsync<DocumentEntity>(
            """
            SELECT d.*, u.username AS uploaded_by_username
            FROM documents d
            LEFT JOIN users u ON u.id = d.uploaded_by_user_id
            WHERE d.cr_id = @CrId AND d.category = @Category
            ORDER BY d.version_number DESC, d.uploaded_at DESC
            """,
            new { CrId = crId, Category = category }))
            .Select(ChangeRequestsController.MapDocDto)
            .ToList();

        return Ok(allForCategory);
    }

    [HttpGet("documents/{docId}/download")]
    public async Task<IActionResult> Download(string docId, [FromQuery] bool inline = false)
    {
        var role = User.FindFirstValue(ClaimTypes.Role);

        await using var conn = dbFactory.CreateConnection();
        var doc = await conn.QueryFirstOrDefaultAsync<DocumentEntity>(
            "SELECT * FROM documents WHERE id = @Id", new { Id = docId });

        if (doc is null) return NotFound(new { message = "Document not found." });

        // Server-side enforcement: QA & Team cannot download Purchase Orders or Effort Breakdowns
        if (DocumentCategories.IsRestrictedFinancial(doc.Category) && !AppRoles.CanViewFinancials(role))
        {
            return StatusCode(StatusCodes.Status403Forbidden,
                new { message = "Access to Purchase Orders and Man-Days breakdowns is restricted to Super Admin and Admin." });
        }

        var stream = fileStorage.OpenRead(doc.StoredRelativePath);
        if (stream is null)
        {
            return NotFound(new { message = "Physical file is missing from server storage." });
        }

        if (inline)
        {
            Response.Headers.ContentDisposition = $"inline; filename=\"{Uri.EscapeDataString(doc.FileName)}\"";
            return File(stream, doc.MimeType);
        }

        return File(stream, doc.MimeType, doc.FileName);
    }

    [HttpDelete("documents/{docId}")]
    [Authorize(Roles = AppRoles.SuperAdmin)]
    public async Task<IActionResult> Delete(string docId)
    {
        await using var conn = dbFactory.CreateConnection();
        var doc = await conn.QueryFirstOrDefaultAsync<DocumentEntity>(
            "SELECT * FROM documents WHERE id = @Id", new { Id = docId });

        if (doc is null) return NotFound(new { message = "Document not found." });

        await conn.ExecuteAsync("DELETE FROM documents WHERE id = @Id", new { Id = docId });
        fileStorage.DeleteIfExists(doc.StoredRelativePath);

        var actorId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        await auditService.LogAsync("Document", docId, "DeleteDocument", actorId,
            $"Deleted '{doc.FileName}' ({doc.Category}) from CR '{doc.CrId}'.");

        return NoContent();
    }

    private static string InferMimeType(string fileName)
    {
        var lower = fileName.ToLowerInvariant();
        if (lower.EndsWith(".pdf")) return "application/pdf";
        if (lower.EndsWith(".png")) return "image/png";
        if (lower.EndsWith(".jpg") || lower.EndsWith(".jpeg")) return "image/jpeg";
        if (lower.EndsWith(".webp")) return "image/webp";
        if (lower.EndsWith(".csv")) return "text/csv";
        if (lower.EndsWith(".txt")) return "text/plain";
        if (lower.EndsWith(".docx")) return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
        if (lower.EndsWith(".xlsx")) return "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
        return "application/octet-stream";
    }
}
