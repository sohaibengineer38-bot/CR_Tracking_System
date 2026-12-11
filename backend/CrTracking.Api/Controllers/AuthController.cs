using System.Security.Claims;
using CrTracking.Api.Data;
using CrTracking.Api.Models;
using CrTracking.Api.Services;
using Dapper;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;

namespace CrTracking.Api.Controllers;

[ApiController]
[Route("api/auth")]
public sealed class AuthController(
    IDbConnectionFactory dbFactory,
    JwtTokenService jwtService,
    AuditService auditService) : ControllerBase
{
    [HttpPost("login")]
    [AllowAnonymous]
    public async Task<ActionResult<LoginResponse>> Login([FromBody] LoginRequest request)
    {
        if (string.IsNullOrWhiteSpace(request.Username) || string.IsNullOrWhiteSpace(request.Password))
        {
            return BadRequest(new { message = "Username and password are required." });
        }

        var normalized = request.Username.Trim().ToLowerInvariant();

        await using var conn = dbFactory.CreateConnection();
        var user = await conn.QueryFirstOrDefaultAsync<UserEntity>(
            "SELECT * FROM users WHERE normalized_username = @Normalized",
            new { Normalized = normalized });

        if (user is null || !BCrypt.Net.BCrypt.Verify(request.Password, user.PasswordHash))
        {
            return Unauthorized(new { message = "Invalid username or password." });
        }

        if (!user.IsActive)
        {
            return StatusCode(StatusCodes.Status403Forbidden,
                new { message = "This user account has been disabled. Contact Super Admin." });
        }

        var token = jwtService.CreateToken(user);
        await auditService.LogAsync("User", user.Id, "Login", user.Id, $"User '{user.Username}' signed in.");

        return Ok(new LoginResponse(token, ToDto(user)));
    }

    [HttpGet("me")]
    [Authorize]
    public async Task<ActionResult<UserDto>> Me()
    {
        var userId = User.FindFirstValue(ClaimTypes.NameIdentifier);
        if (string.IsNullOrEmpty(userId))
        {
            return Unauthorized();
        }

        await using var conn = dbFactory.CreateConnection();
        var user = await conn.QueryFirstOrDefaultAsync<UserEntity>(
            "SELECT * FROM users WHERE id = @Id",
            new { Id = userId });

        if (user is null || !user.IsActive)
        {
            return Unauthorized();
        }

        return Ok(ToDto(user));
    }

    public static UserDto ToDto(UserEntity u) => new(
        u.Id,
        u.Username,
        u.FullName,
        u.Role,
        u.IsActive,
        u.CreatedAt.ToString("O"),
        u.UpdatedAt.ToString("O"));
}
