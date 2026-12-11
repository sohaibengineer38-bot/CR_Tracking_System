using System.IdentityModel.Tokens.Jwt;
using System.Security.Claims;
using System.Text;
using CrTracking.Api.Models;
using Microsoft.IdentityModel.Tokens;

namespace CrTracking.Api.Services;

public sealed class JwtTokenService(IConfiguration configuration)
{
    public string CreateToken(UserEntity user)
    {
        var secret = configuration["Jwt:SecretKey"]
            ?? throw new InvalidOperationException("Missing Jwt:SecretKey");
        var issuer = configuration["Jwt:Issuer"] ?? "CrTracking.Api";
        var audience = configuration["Jwt:Audience"] ?? "CrTracking.Web";
        var expiryHours = configuration.GetValue<int?>("Jwt:ExpiryHours") ?? 24;

        var key = new SymmetricSecurityKey(Encoding.UTF8.GetBytes(secret));
        var credentials = new SigningCredentials(key, SecurityAlgorithms.HmacSha256);

        var claims = new List<Claim>
        {
            new(JwtRegisteredClaimNames.Sub, user.Id),
            new(ClaimTypes.NameIdentifier, user.Id),
            new(ClaimTypes.Name, user.Username),
            new("fullName", user.FullName),
            new(ClaimTypes.Role, user.Role),
            new(JwtRegisteredClaimNames.Jti, Guid.NewGuid().ToString())
        };

        var token = new JwtSecurityToken(
            issuer: issuer,
            audience: audience,
            claims: claims,
            expires: DateTime.UtcNow.AddHours(expiryHours),
            signingCredentials: credentials);

        return new JwtSecurityTokenHandler().WriteToken(token);
    }
}
