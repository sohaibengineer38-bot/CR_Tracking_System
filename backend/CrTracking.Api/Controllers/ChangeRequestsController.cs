using System.Security.Claims;
using CrTracking.Api.Data;
using CrTracking.Api.Models;
using CrTracking.Api.Services;
using Dapper;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CrTracking.Api.Controllers;

[ApiController]
[Route("api/crs")]
[Authorize]
public sealed class ChangeRequestsController(
    IDbConnectionFactory dbFactory,
    IFileStorageService fileStorage,
    AuditService auditService) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<List<ChangeRequestDto>>> GetAll([FromQuery] string? projectId = null)
    {
        var role = User.FindFirstValue(ClaimTypes.Role);
        var canViewFinancials = AppRoles.CanViewFinancials(role);

        await using var conn = dbFactory.CreateConnection();
        var crs = string.IsNullOrWhiteSpace(projectId)
            ? (await conn.QueryAsync<ChangeRequestEntity>(
                "SELECT * FROM change_requests ORDER BY created_at DESC, updated_at DESC")).ToList()
            : (await conn.QueryAsync<ChangeRequestEntity>(
                "SELECT * FROM change_requests WHERE project_id = @ProjectId ORDER BY created_at DESC, updated_at DESC",
                new { ProjectId = projectId })).ToList();

        if (crs.Count == 0) return Ok(new List<ChangeRequestDto>());

        var docs = (await conn.QueryAsync<DocumentEntity>(
            """
            SELECT d.*, u.username AS uploaded_by_username
            FROM documents d
            LEFT JOIN users u ON u.id = d.uploaded_by_user_id
            ORDER BY d.version_number DESC, d.uploaded_at DESC
            """)).ToList();

        var docsByCr = docs.GroupBy(d => d.CrId).ToDictionary(g => g.Key, g => g.ToList());

        var result = crs.Select(cr => MapDto(cr, docsByCr.GetValueOrDefault(cr.Id) ?? [], canViewFinancials)).ToList();
        return Ok(result);
    }

    [HttpGet("{id}")]
    public async Task<ActionResult<ChangeRequestDto>> GetById(string id)
    {
        var role = User.FindFirstValue(ClaimTypes.Role);
        var canViewFinancials = AppRoles.CanViewFinancials(role);

        await using var conn = dbFactory.CreateConnection();
        var cr = await conn.QueryFirstOrDefaultAsync<ChangeRequestEntity>(
            "SELECT * FROM change_requests WHERE id = @Id", new { Id = id });

        if (cr is null) return NotFound(new { message = "Change Request not found." });

        var docs = (await conn.QueryAsync<DocumentEntity>(
            """
            SELECT d.*, u.username AS uploaded_by_username
            FROM documents d
            LEFT JOIN users u ON u.id = d.uploaded_by_user_id
            WHERE d.cr_id = @CrId
            ORDER BY d.version_number DESC, d.uploaded_at DESC
            """,
            new { CrId = id })).ToList();

        return Ok(MapDto(cr, docs, canViewFinancials));
    }

    [HttpPost]
    [Authorize(Roles = $"{AppRoles.SuperAdmin},{AppRoles.Admin}")]
    public async Task<ActionResult<ChangeRequestDto>> Create([FromBody] CreateCrRequest request)
    {
        var name = request.Name?.Trim() ?? string.Empty;
        if (name.Length < 3 || name.Length > 200)
        {
            return BadRequest(new { message = "CR name must be between 3 and 200 characters." });
        }

        if (string.IsNullOrWhiteSpace(request.ProjectId))
        {
            return BadRequest(new { message = "A valid Project bucket must be selected." });
        }

        if (request.ManDays is < 0)
        {
            return BadRequest(new { message = "Man-Days cannot be negative." });
        }

        if (!TryParseNullableDate(request.DevKickOffDate, out var kickOff))
            return BadRequest(new { message = "Invalid Dev Kick-Off Date format (expected YYYY-MM-DD)." });

        if (!TryParseNullableDate(request.UatDate, out var uatDate))
            return BadRequest(new { message = "Invalid UAT Date format (expected YYYY-MM-DD)." });

        if (!TryParseNullableDate(request.ProductionDate, out var prodDate))
            return BadRequest(new { message = "Invalid Production Date format (expected YYYY-MM-DD)." });

        await using var conn = dbFactory.CreateConnection();
        var project = await conn.QueryFirstOrDefaultAsync<ProjectEntity>(
            "SELECT * FROM projects WHERE id = @Id", new { Id = request.ProjectId });

        if (project is null)
        {
            return BadRequest(new { message = "Selected Project bucket does not exist." });
        }

        var code = string.IsNullOrWhiteSpace(request.Code)
            ? await GenerateNextCodeAsync(conn, project)
            : request.Code.Trim();

        var actorId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        var now = DateTime.UtcNow;

        var entity = new ChangeRequestEntity
        {
            Id = $"cr-{Guid.NewGuid()}",
            ProjectId = project.Id,
            Code = code,
            Name = name,
            CrStatus = string.IsNullOrWhiteSpace(request.CrStatus) ? "Not Started" : request.CrStatus.Trim(),
            ManDays = request.ManDays,
            SdStatus = string.IsNullOrWhiteSpace(request.SdStatus) ? "Not Started" : request.SdStatus.Trim(),
            DevKickOffDate = kickOff,
            DevelopmentStatus = string.IsNullOrWhiteSpace(request.DevelopmentStatus)
                ? "Not Started"
                : request.DevelopmentStatus.Trim(),
            UatDate = uatDate,
            UatStatus = string.IsNullOrWhiteSpace(request.UatStatus) ? "Not Started" : request.UatStatus.Trim(),
            ProductionDate = prodDate,
            Remarks = request.Remarks?.Trim() ?? string.Empty,
            CreatedByUserId = actorId,
            UpdatedByUserId = actorId,
            CreatedAt = now,
            UpdatedAt = now
        };

        await conn.ExecuteAsync(
            """
            INSERT INTO change_requests (
                id, project_id, code, name, cr_status, man_days, sd_status, dev_kick_off_date,
                development_status, uat_date, uat_status, production_date, remarks,
                created_by_user_id, updated_by_user_id, created_at, updated_at
            ) VALUES (
                @Id, @ProjectId, @Code, @Name, @CrStatus, @ManDays, @SdStatus, @DevKickOffDate,
                @DevelopmentStatus, @UatDate, @UatStatus, @ProductionDate, @Remarks,
                @CreatedByUserId, @UpdatedByUserId, @CreatedAt, @UpdatedAt
            )
            """,
            entity);

        await auditService.LogAsync("ChangeRequest", entity.Id, "CreateCr", actorId,
            $"Created CR '{entity.Code} - {entity.Name}' under project '{project.Name}'.");

        return CreatedAtAction(nameof(GetById), new { id = entity.Id }, MapDto(entity, [], true));
    }

    [HttpPatch("{id}")]
    public async Task<ActionResult<ChangeRequestDto>> Patch(string id, [FromBody] PatchCrRequest patch)
    {
        var role = User.FindFirstValue(ClaimTypes.Role);
        var actorId = User.FindFirstValue(ClaimTypes.NameIdentifier);

        if (!AppRoles.CanEditUatAndRemarks(role))
        {
            return Forbid();
        }

        // Strict server-side enforcement: QA may ONLY update uatDate, uatStatus, and remarks
        if (role == AppRoles.QA)
        {
            var touchesRestrictedFields =
                patch.ProjectId is not null ||
                patch.Code is not null ||
                patch.Name is not null ||
                patch.CrStatus is not null ||
                patch.ManDays is not null ||
                patch.ClearManDays ||
                patch.SdStatus is not null ||
                patch.DevKickOffDate is not null ||
                patch.ClearDevKickOffDate ||
                patch.DevelopmentStatus is not null ||
                patch.ProductionDate is not null ||
                patch.ClearProductionDate;

            if (touchesRestrictedFields)
            {
                return StatusCode(StatusCodes.Status403Forbidden,
                    new { message = "QA role can only update UAT Date, UAT Status, Remarks, and Test Cases." });
            }
        }

        await using var conn = dbFactory.CreateConnection();
        var existing = await conn.QueryFirstOrDefaultAsync<ChangeRequestEntity>(
            "SELECT * FROM change_requests WHERE id = @Id", new { Id = id });

        if (existing is null) return NotFound(new { message = "Change Request not found." });

        if (AppRoles.CanEditCrAllFields(role))
        {
            if (!string.IsNullOrWhiteSpace(patch.ProjectId) && patch.ProjectId != existing.ProjectId)
            {
                var projExists = await conn.ExecuteScalarAsync<int>(
                    "SELECT COUNT(*) FROM projects WHERE id = @Id", new { Id = patch.ProjectId });
                if (projExists == 0)
                    return BadRequest(new { message = "Target Project bucket does not exist." });
                existing.ProjectId = patch.ProjectId;
            }

            if (patch.Code is not null)
            {
                var trimmed = patch.Code.Trim();
                if (trimmed.Length == 0) return BadRequest(new { message = "CR code cannot be empty." });
                existing.Code = trimmed;
            }

            if (patch.Name is not null)
            {
                var trimmed = patch.Name.Trim();
                if (trimmed.Length < 3) return BadRequest(new { message = "CR name must be at least 3 characters." });
                existing.Name = trimmed;
            }

            if (!string.IsNullOrWhiteSpace(patch.CrStatus))
                existing.CrStatus = patch.CrStatus.Trim();

            if (patch.ClearManDays)
                existing.ManDays = null;
            else if (patch.ManDays is not null)
            {
                if (patch.ManDays < 0) return BadRequest(new { message = "Man-Days cannot be negative." });
                existing.ManDays = patch.ManDays;
            }

            if (!string.IsNullOrWhiteSpace(patch.SdStatus))
                existing.SdStatus = patch.SdStatus.Trim();

            if (patch.ClearDevKickOffDate)
                existing.DevKickOffDate = null;
            else if (patch.DevKickOffDate is not null)
            {
                if (!TryParseNullableDate(patch.DevKickOffDate, out var parsedDate))
                    return BadRequest(new { message = "Invalid Dev Kick-Off Date." });
                existing.DevKickOffDate = parsedDate;
            }

            if (!string.IsNullOrWhiteSpace(patch.DevelopmentStatus))
                existing.DevelopmentStatus = patch.DevelopmentStatus.Trim();

            if (patch.ClearProductionDate)
                existing.ProductionDate = null;
            else if (patch.ProductionDate is not null)
            {
                if (!TryParseNullableDate(patch.ProductionDate, out var parsedProd))
                    return BadRequest(new { message = "Invalid Production Date." });
                existing.ProductionDate = parsedProd;
            }
        }

        // Allowed for SuperAdmin, Admin, and QA
        if (patch.ClearUatDate)
            existing.UatDate = null;
        else if (patch.UatDate is not null)
        {
            if (!TryParseNullableDate(patch.UatDate, out var parsedUat))
                return BadRequest(new { message = "Invalid UAT Date." });
            existing.UatDate = parsedUat;
        }

        if (!string.IsNullOrWhiteSpace(patch.UatStatus))
            existing.UatStatus = patch.UatStatus.Trim();

        if (patch.Remarks is not null)
            existing.Remarks = patch.Remarks.Trim();

        existing.UpdatedByUserId = actorId;
        existing.UpdatedAt = DateTime.UtcNow;

        await conn.ExecuteAsync(
            """
            UPDATE change_requests
            SET project_id = @ProjectId,
                code = @Code,
                name = @Name,
                cr_status = @CrStatus,
                man_days = @ManDays,
                sd_status = @SdStatus,
                dev_kick_off_date = @DevKickOffDate,
                development_status = @DevelopmentStatus,
                uat_date = @UatDate,
                uat_status = @UatStatus,
                production_date = @ProductionDate,
                remarks = @Remarks,
                updated_by_user_id = @UpdatedByUserId,
                updated_at = @UpdatedAt
            WHERE id = @Id
            """,
            existing);

        await auditService.LogAsync("ChangeRequest", existing.Id, "UpdateCr", actorId,
            $"Updated CR '{existing.Code}' (Status: {existing.CrStatus}, SD: {existing.SdStatus}, UAT: {existing.UatStatus}).");

        var docs = (await conn.QueryAsync<DocumentEntity>(
            """
            SELECT d.*, u.username AS uploaded_by_username
            FROM documents d
            LEFT JOIN users u ON u.id = d.uploaded_by_user_id
            WHERE d.cr_id = @CrId
            ORDER BY d.version_number DESC, d.uploaded_at DESC
            """,
            new { CrId = id })).ToList();

        return Ok(MapDto(existing, docs, AppRoles.CanViewFinancials(role)));
    }

    [HttpDelete("{id}")]
    [Authorize(Roles = AppRoles.SuperAdmin)]
    public async Task<IActionResult> Delete(string id)
    {
        await using var conn = dbFactory.CreateConnection();
        var existing = await conn.QueryFirstOrDefaultAsync<ChangeRequestEntity>(
            "SELECT * FROM change_requests WHERE id = @Id", new { Id = id });

        if (existing is null) return NotFound(new { message = "Change Request not found." });

        await conn.ExecuteAsync("DELETE FROM change_requests WHERE id = @Id", new { Id = id });
        fileStorage.DeleteCrFolderIfExists(id);

        var actorId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        await auditService.LogAsync("ChangeRequest", id, "DeleteCr", actorId,
            $"Deleted CR '{existing.Code} - {existing.Name}'.");

        return NoContent();
    }

    public static DocumentAttachmentDto MapDocDto(DocumentEntity d) => new(
        d.Id,
        d.Category,
        d.FileName,
        d.MimeType,
        d.Size,
        d.VersionNumber,
        d.UploadedAt.ToString("O"),
        d.UploadedByUsername);

    public static ChangeRequestDto MapDto(
        ChangeRequestEntity cr,
        List<DocumentEntity> docs,
        bool canViewFinancials)
    {
        List<DocumentAttachmentDto> ForCat(string cat) =>
            docs.Where(d => d.Category == cat).Select(MapDocDto).ToList();

        return new ChangeRequestDto(
            cr.Id,
            cr.ProjectId,
            cr.Code,
            cr.Name,
            cr.CrStatus,
            ForCat(DocumentCategories.BrdDocument),
            canViewFinancials ? cr.ManDays : null,
            canViewFinancials ? ForCat(DocumentCategories.ManDaysBreakdown) : [],
            canViewFinancials ? ForCat(DocumentCategories.PurchaseOrder) : [],
            ForCat(DocumentCategories.SdDocument),
            cr.SdStatus,
            cr.DevKickOffDate?.ToString("yyyy-MM-dd"),
            cr.DevelopmentStatus,
            ForCat(DocumentCategories.TestCases),
            cr.UatDate?.ToString("yyyy-MM-dd"),
            cr.UatStatus,
            cr.ProductionDate?.ToString("yyyy-MM-dd"),
            ForCat(DocumentCategories.MopDocument),
            cr.Remarks,
            ForCat(DocumentCategories.RemarksDocument),
            cr.CreatedAt.ToString("O"),
            cr.UpdatedAt.ToString("O"));
    }

    private static bool TryParseNullableDate(string? raw, out DateTime? result)
    {
        result = null;
        if (string.IsNullOrWhiteSpace(raw)) return true;
        if (DateTime.TryParse(raw, out var parsed))
        {
            result = parsed.Date;
            return true;
        }
        return false;
    }

    private static async Task<string> GenerateNextCodeAsync(System.Data.IDbConnection conn, ProjectEntity project)
    {
        var codes = await conn.QueryAsync<string>(
            "SELECT code FROM change_requests WHERE project_id = @ProjectId",
            new { ProjectId = project.Id });

        var maxNum = 0;
        foreach (var c in codes)
        {
            var digits = new string(c.Reverse().TakeWhile(char.IsDigit).Reverse().ToArray());
            if (int.TryParse(digits, out var n) && n > maxNum) maxNum = n;
        }

        return $"{project.Code.ToUpperInvariant()}-CR-{(maxNum + 1):D3}";
    }
}
