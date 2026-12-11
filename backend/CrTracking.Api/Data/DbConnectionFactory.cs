using MySqlConnector;

namespace CrTracking.Api.Data;

public interface IDbConnectionFactory
{
    MySqlConnection CreateConnection();
}

public sealed class MySqlConnectionFactory(IConfiguration configuration) : IDbConnectionFactory
{
    private readonly string _connectionString =
        configuration.GetConnectionString("DefaultConnection")
        ?? throw new InvalidOperationException("Missing ConnectionStrings:DefaultConnection");

    public MySqlConnection CreateConnection() => new(_connectionString);
}
