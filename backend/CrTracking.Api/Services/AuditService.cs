using CrTracking.Api.Data;
using Dapper;

namespace CrTracking.Api.Services;

public sealed class AuditService(IDbConnectionFactory dbFactory)
{
    public async Task LogAsync(
        string entityType,
        string entityId,
        string action,
        string? performedByUserId,
        string summary)
    {
        await using var conn = dbFactory.CreateConnection();
        await conn.ExecuteAsync(
            """
            INSERT INTO audit_logs (id, entity_type, entity_id, action, performed_by_user_id, summary, created_at)
            VALUES (@Id, @EntityType, @EntityId, @Action, @PerformedByUserId, @Summary, @CreatedAt)
            """,
            new
            {
                Id = Guid.NewGuid().ToString(),
                EntityType = entityType,
                EntityId = entityId,
                Action = action,
                PerformedByUserId = performedByUserId,
                Summary = summary.Length > 500 ? summary[..500] : summary,
                CreatedAt = DateTime.UtcNow
            });
    }
}
