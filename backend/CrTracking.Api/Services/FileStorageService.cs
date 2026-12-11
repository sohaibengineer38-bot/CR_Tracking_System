namespace CrTracking.Api.Services;

public interface IFileStorageService
{
    long MaxFileSizeBytes { get; }
    Task<string> SaveStreamAsync(string crId, string originalFileName, Stream content, CancellationToken ct = default);
    Task<string> SaveBytesAsync(string crId, string originalFileName, byte[] bytes, CancellationToken ct = default);
    Stream? OpenRead(string relativePath);
    void DeleteIfExists(string relativePath);
    void DeleteCrFolderIfExists(string crId);
}

public sealed class LocalDiskFileStorageService : IFileStorageService
{
    private readonly string _rootPath;
    public long MaxFileSizeBytes { get; }

    public LocalDiskFileStorageService(IConfiguration configuration)
    {
        var configuredRoot = configuration["Storage:RootPath"];
        _rootPath = string.IsNullOrWhiteSpace(configuredRoot)
            ? Path.Combine(AppContext.BaseDirectory, "Storage")
            : configuredRoot;

        MaxFileSizeBytes = configuration.GetValue<long?>("Storage:MaxFileSizeBytes") ?? (50L * 1024 * 1024);
        Directory.CreateDirectory(_rootPath);
    }

    public async Task<string> SaveStreamAsync(
        string crId,
        string originalFileName,
        Stream content,
        CancellationToken ct = default)
    {
        var (relativePath, fullPath) = AllocatePaths(crId, originalFileName);
        await using var target = new FileStream(fullPath, FileMode.Create, FileAccess.Write, FileShare.None);
        await content.CopyToAsync(target, ct);
        return relativePath;
    }

    public async Task<string> SaveBytesAsync(
        string crId,
        string originalFileName,
        byte[] bytes,
        CancellationToken ct = default)
    {
        var (relativePath, fullPath) = AllocatePaths(crId, originalFileName);
        await File.WriteAllBytesAsync(fullPath, bytes, ct);
        return relativePath;
    }

    public Stream? OpenRead(string relativePath)
    {
        var fullPath = ResolveSafePath(relativePath);
        if (fullPath is null || !File.Exists(fullPath))
        {
            return null;
        }
        return new FileStream(fullPath, FileMode.Open, FileAccess.Read, FileShare.Read);
    }

    public void DeleteIfExists(string relativePath)
    {
        var fullPath = ResolveSafePath(relativePath);
        if (fullPath is not null && File.Exists(fullPath))
        {
            File.Delete(fullPath);
        }
    }

    public void DeleteCrFolderIfExists(string crId)
    {
        var safeFolder = SanitizeSegment(crId);
        var fullFolder = ResolveSafePath(safeFolder);
        if (fullFolder is not null && Directory.Exists(fullFolder))
        {
            Directory.Delete(fullFolder, recursive: true);
        }
    }

    private (string RelativePath, string FullPath) AllocatePaths(string crId, string originalFileName)
    {
        var safeCrFolder = SanitizeSegment(crId);
        var ext = Path.GetExtension(originalFileName ?? string.Empty);
        if (ext.Length > 15 || ext.Any(c => !char.IsLetterOrDigit(c) && c != '.'))
        {
            ext = ".bin";
        }

        var storedName = $"{Guid.NewGuid():N}{ext.ToLowerInvariant()}";
        var relativePath = Path.Combine(safeCrFolder, storedName);
        var fullPath = ResolveSafePath(relativePath)
            ?? throw new InvalidOperationException("Resolved storage path escaped root directory.");

        Directory.CreateDirectory(Path.GetDirectoryName(fullPath)!);
        return (relativePath.Replace('\\', '/'), fullPath);
    }

    private string? ResolveSafePath(string relativePath)
    {
        if (string.IsNullOrWhiteSpace(relativePath)) return null;
        var rootFull = Path.GetFullPath(_rootPath);
        var combined = Path.GetFullPath(Path.Combine(rootFull, relativePath));
        return combined.StartsWith(rootFull, StringComparison.OrdinalIgnoreCase) ? combined : null;
    }

    private static string SanitizeSegment(string value)
    {
        var chars = value.Where(c => char.IsLetterOrDigit(c) || c == '-' || c == '_').ToArray();
        return chars.Length > 0 ? new string(chars) : "misc";
    }
}
