using System.Security.Claims;
using CrTracking.Api.Data;
using CrTracking.Api.Models;
using CrTracking.Api.Services;
using Dapper;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CrTracking.Api.Controllers;

[ApiController]
[Route("api/projects")]
[Authorize]
public sealed class ProjectsController(
    IDbConnectionFactory dbFactory,
    IFileStorageService fileStorage,
    AuditService auditService) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<List<ProjectBucketDto>>> GetAll()
    {
        await using var conn = dbFactory.CreateConnection();
        var rows = await conn.QueryAsync<ProjectEntity>(
            "SELECT * FROM projects ORDER BY created_at ASC");

        return Ok(rows.Select(ToDto).ToList());
    }

    [HttpPost]
    [Authorize(Roles = AppRoles.SuperAdmin)]
    public async Task<ActionResult<ProjectBucketDto>> Create([FromBody] SaveProjectBucketRequest request)
    {
        var name = request.Name?.Trim() ?? string.Empty;
        if (name.Length < 2 || name.Length > 100)
        {
            return BadRequest(new { message = "Project name must be between 2 and 100 characters." });
        }

        var code = string.IsNullOrWhiteSpace(request.Code)
            ? new string(name.Where(char.IsLetterOrDigit).Take(6).ToArray()).ToUpperInvariant()
            : request.Code.Trim().ToUpperInvariant();

        if (code.Length < 2)
        {
            return BadRequest(new { message = "Project code must be at least 2 characters." });
        }

        await using var conn = dbFactory.CreateConnection();
        var codeExists = await conn.ExecuteScalarAsync<int>(
            "SELECT COUNT(*) FROM projects WHERE UPPER(code) = @Code",
            new { Code = code });

        if (codeExists > 0)
        {
            return Conflict(new { message = $"A project with code '{code}' already exists." });
        }

        var now = DateTime.UtcNow;
        var actorId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        var entity = new ProjectEntity
        {
            Id = $"bucket-{Guid.NewGuid()}",
            Name = name,
            Code = code,
            Description = request.Description?.Trim() ?? string.Empty,
            CreatedByUserId = actorId,
            CreatedAt = now,
            UpdatedAt = now
        };

        await conn.ExecuteAsync(
            """
            INSERT INTO projects (id, name, code, description, created_by_user_id, created_at, updated_at)
            VALUES (@Id, @Name, @Code, @Description, @CreatedByUserId, @CreatedAt, @UpdatedAt)
            """,
            entity);

        await auditService.LogAsync("Project", entity.Id, "CreateProject", actorId,
            $"Created project '{entity.Name}' ({entity.Code}).");

        return CreatedAtAction(nameof(GetAll), new { id = entity.Id }, ToDto(entity));
    }

    [HttpPut("{id}")]
    [Authorize(Roles = AppRoles.SuperAdmin)]
    public async Task<ActionResult<ProjectBucketDto>> Update(string id, [FromBody] SaveProjectBucketRequest request)
    {
        var name = request.Name?.Trim() ?? string.Empty;
        var code = request.Code?.Trim().ToUpperInvariant() ?? string.Empty;
        if (name.Length < 2 || code.Length < 2)
        {
            return BadRequest(new { message = "Project name and code must be at least 2 characters." });
        }

        await using var conn = dbFactory.CreateConnection();
        var existing = await conn.QueryFirstOrDefaultAsync<ProjectEntity>(
            "SELECT * FROM projects WHERE id = @Id", new { Id = id });

        if (existing is null) return NotFound(new { message = "Project not found." });

        var duplicateCode = await conn.ExecuteScalarAsync<int>(
            "SELECT COUNT(*) FROM projects WHERE UPPER(code) = @Code AND id <> @Id",
            new { Code = code, Id = id });

        if (duplicateCode > 0)
        {
            return Conflict(new { message = $"Another project already uses code '{code}'." });
        }

        existing.Name = name;
        existing.Code = code;
        existing.Description = request.Description?.Trim() ?? string.Empty;
        existing.UpdatedAt = DateTime.UtcNow;

        await conn.ExecuteAsync(
            """
            UPDATE projects
            SET name = @Name, code = @Code, description = @Description, updated_at = @UpdatedAt
            WHERE id = @Id
            """,
            existing);

        var actorId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        await auditService.LogAsync("Project", existing.Id, "UpdateProject", actorId,
            $"Updated project '{existing.Name}' ({existing.Code}).");

        return Ok(ToDto(existing));
    }

    [HttpDelete("{id}")]
    [Authorize(Roles = AppRoles.SuperAdmin)]
    public async Task<IActionResult> Delete(string id)
    {
        await using var conn = dbFactory.CreateConnection();
        var existing = await conn.QueryFirstOrDefaultAsync<ProjectEntity>(
            "SELECT * FROM projects WHERE id = @Id", new { Id = id });

        if (existing is null) return NotFound(new { message = "Project not found." });

        var childCrIds = (await conn.QueryAsync<string>(
            "SELECT id FROM change_requests WHERE project_id = @ProjectId",
            new { ProjectId = id })).ToList();

        await conn.ExecuteAsync("DELETE FROM projects WHERE id = @Id", new { Id = id });

        foreach (var crId in childCrIds)
        {
            fileStorage.DeleteCrFolderIfExists(crId);
        }

        var actorId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        await auditService.LogAsync("Project", id, "DeleteProject", actorId,
            $"Deleted project '{existing.Name}' and {childCrIds.Count} CR(s).");

        return NoContent();
    }

    public static ProjectBucketDto ToDto(ProjectEntity p) => new(
        p.Id,
        p.Name,
        p.Code,
        p.Description,
        p.CreatedAt.ToString("O"),
        p.UpdatedAt.ToString("O"));
}
