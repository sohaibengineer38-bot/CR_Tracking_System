using System.Security.Claims;
using CrTracking.Api.Data;
using CrTracking.Api.Models;
using CrTracking.Api.Services;
using Dapper;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CrTracking.Api.Controllers;

[ApiController]
[Route("api/users")]
[Authorize(Roles = AppRoles.SuperAdmin)]
public sealed class UsersController(
    IDbConnectionFactory dbFactory,
    AuditService auditService) : ControllerBase
{
    [HttpGet]
    public async Task<ActionResult<List<UserDto>>> GetAll()
    {
        await using var conn = dbFactory.CreateConnection();
        var users = await conn.QueryAsync<UserEntity>(
            "SELECT * FROM users ORDER BY created_at ASC");

        return Ok(users.Select(AuthController.ToDto).ToList());
    }

    [HttpPost]
    public async Task<ActionResult<UserDto>> Create([FromBody] CreateUserRequest request)
    {
        var username = request.Username?.Trim() ?? string.Empty;
        if (username.Length < 3 || username.Length > 80)
        {
            return BadRequest(new { message = "Username must be between 3 and 80 characters." });
        }

        if (username.Any(char.IsWhiteSpace))
        {
            return BadRequest(new { message = "Username cannot contain spaces (e.g. use john.doe)." });
        }

        if (string.IsNullOrWhiteSpace(request.Password) || request.Password.Length < 6)
        {
            return BadRequest(new { message = "Password must be at least 6 characters." });
        }

        if (!AppRoles.IsValid(request.Role))
        {
            return BadRequest(new { message = $"Invalid role. Allowed roles: {string.Join(", ", AppRoles.All)}." });
        }

        var normalized = username.ToLowerInvariant();
        await using var conn = dbFactory.CreateConnection();

        var exists = await conn.ExecuteScalarAsync<int>(
            "SELECT COUNT(*) FROM users WHERE normalized_username = @Normalized",
            new { Normalized = normalized });

        if (exists > 0)
        {
            return Conflict(new { message = $"Username '{username}' already exists." });
        }

        var now = DateTime.UtcNow;
        var entity = new UserEntity
        {
            Id = Guid.NewGuid().ToString(),
            Username = username,
            NormalizedUsername = normalized,
            FullName = string.IsNullOrWhiteSpace(request.FullName) ? username : request.FullName.Trim(),
            PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.Password),
            Role = request.Role,
            IsActive = true,
            CreatedAt = now,
            UpdatedAt = now
        };

        await conn.ExecuteAsync(
            """
            INSERT INTO users (id, username, normalized_username, full_name, password_hash, role, is_active, created_at, updated_at)
            VALUES (@Id, @Username, @NormalizedUsername, @FullName, @PasswordHash, @Role, @IsActive, @CreatedAt, @UpdatedAt)
            """,
            entity);

        var actorId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        await auditService.LogAsync("User", entity.Id, "CreateUser", actorId,
            $"Created user '{entity.Username}' with role '{entity.Role}'.");

        return CreatedAtAction(nameof(GetAll), new { id = entity.Id }, AuthController.ToDto(entity));
    }

    [HttpPut("{id}")]
    public async Task<ActionResult<UserDto>> Update(string id, [FromBody] UpdateUserRequest request)
    {
        if (!AppRoles.IsValid(request.Role))
        {
            return BadRequest(new { message = $"Invalid role. Allowed roles: {string.Join(", ", AppRoles.All)}." });
        }

        var actorId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (actorId == id && request.Role != AppRoles.SuperAdmin)
        {
            return BadRequest(new { message = "You cannot remove your own SuperAdmin role." });
        }
        if (actorId == id && !request.IsActive)
        {
            return BadRequest(new { message = "You cannot disable your own account." });
        }

        var hasNewPassword = !string.IsNullOrWhiteSpace(request.NewPassword);
        if (hasNewPassword && request.NewPassword!.Length < 6)
        {
            return BadRequest(new { message = "New password must be at least 6 characters." });
        }

        await using var conn = dbFactory.CreateConnection();
        var user = await conn.QueryFirstOrDefaultAsync<UserEntity>(
            "SELECT * FROM users WHERE id = @Id", new { Id = id });

        if (user is null) return NotFound(new { message = "User not found." });

        user.FullName = string.IsNullOrWhiteSpace(request.FullName) ? user.Username : request.FullName.Trim();
        user.Role = request.Role;
        user.IsActive = request.IsActive;
        user.UpdatedAt = DateTime.UtcNow;

        if (hasNewPassword)
        {
            user.PasswordHash = BCrypt.Net.BCrypt.HashPassword(request.NewPassword!);
            await conn.ExecuteAsync(
                """
                UPDATE users
                SET full_name = @FullName, role = @Role, is_active = @IsActive,
                    password_hash = @PasswordHash, updated_at = @UpdatedAt
                WHERE id = @Id
                """,
                user);
        }
        else
        {
            await conn.ExecuteAsync(
                """
                UPDATE users
                SET full_name = @FullName, role = @Role, is_active = @IsActive, updated_at = @UpdatedAt
                WHERE id = @Id
                """,
                user);
        }

        var summary = $"Saved user '{user.Username}' (Role: {user.Role}, Active: {user.IsActive}{(hasNewPassword ? ", Password Reset" : "")}).";
        await auditService.LogAsync("User", user.Id, "UpdateUser", actorId, summary);

        return Ok(AuthController.ToDto(user));
    }

    [HttpPatch("{id}/role")]
    public async Task<ActionResult<UserDto>> UpdateRole(string id, [FromBody] UpdateUserRoleRequest request)
    {
        if (!AppRoles.IsValid(request.Role))
        {
            return BadRequest(new { message = $"Invalid role. Allowed roles: {string.Join(", ", AppRoles.All)}." });
        }

        var actorId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (actorId == id && request.Role != AppRoles.SuperAdmin)
        {
            return BadRequest(new { message = "You cannot remove your own SuperAdmin role." });
        }

        await using var conn = dbFactory.CreateConnection();
        var user = await conn.QueryFirstOrDefaultAsync<UserEntity>(
            "SELECT * FROM users WHERE id = @Id", new { Id = id });

        if (user is null) return NotFound(new { message = "User not found." });

        user.Role = request.Role;
        user.UpdatedAt = DateTime.UtcNow;

        await conn.ExecuteAsync(
            "UPDATE users SET role = @Role, updated_at = @UpdatedAt WHERE id = @Id",
            new { user.Role, user.UpdatedAt, user.Id });

        await auditService.LogAsync("User", user.Id, "UpdateRole", actorId,
            $"Updated role for '{user.Username}' to '{user.Role}'.");

        return Ok(AuthController.ToDto(user));
    }

    [HttpPatch("{id}/status")]
    public async Task<ActionResult<UserDto>> UpdateStatus(string id, [FromBody] UpdateUserStatusRequest request)
    {
        var actorId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (actorId == id && !request.IsActive)
        {
            return BadRequest(new { message = "You cannot disable your own account." });
        }

        await using var conn = dbFactory.CreateConnection();
        var user = await conn.QueryFirstOrDefaultAsync<UserEntity>(
            "SELECT * FROM users WHERE id = @Id", new { Id = id });

        if (user is null) return NotFound(new { message = "User not found." });

        user.IsActive = request.IsActive;
        user.UpdatedAt = DateTime.UtcNow;

        await conn.ExecuteAsync(
            "UPDATE users SET is_active = @IsActive, updated_at = @UpdatedAt WHERE id = @Id",
            new { user.IsActive, user.UpdatedAt, user.Id });

        await auditService.LogAsync("User", user.Id, "UpdateStatus", actorId,
            $"{(request.IsActive ? "Enabled" : "Disabled")} user '{user.Username}'.");

        return Ok(AuthController.ToDto(user));
    }

    [HttpPost("{id}/reset-password")]
    public async Task<IActionResult> ResetPassword(string id, [FromBody] ResetPasswordRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.NewPassword) || request.NewPassword.Length < 6)
        {
            return BadRequest(new { message = "New password must be at least 6 characters." });
        }

        await using var conn = dbFactory.CreateConnection();
        var user = await conn.QueryFirstOrDefaultAsync<UserEntity>(
            "SELECT * FROM users WHERE id = @Id", new { Id = id });

        if (user is null) return NotFound(new { message = "User not found." });

        var newHash = BCrypt.Net.BCrypt.HashPassword(request.NewPassword);
        await conn.ExecuteAsync(
            "UPDATE users SET password_hash = @Hash, updated_at = @UpdatedAt WHERE id = @Id",
            new { Hash = newHash, UpdatedAt = DateTime.UtcNow, Id = id });

        var actorId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        await auditService.LogAsync("User", user.Id, "ResetPassword", actorId,
            $"Reset password for user '{user.Username}'.");

        return Ok(new { message = $"Password updated for {user.Username}." });
    }
}
