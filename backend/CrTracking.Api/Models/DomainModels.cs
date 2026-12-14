namespace CrTracking.Api.Models;

public static class AppRoles
{
    public const string SuperAdmin = "SuperAdmin";
    public const string Admin = "Admin";
    public const string QA = "QA";
    public const string Team = "Team";

    public static readonly string[] All = [SuperAdmin, Admin, QA, Team];

    public static bool IsValid(string? role) =>
        !string.IsNullOrWhiteSpace(role) && All.Contains(role, StringComparer.Ordinal);

    public static bool CanViewFinancials(string? role) =>
        role is SuperAdmin or Admin;

    public static bool CanEditCrAllFields(string? role) =>
        role is SuperAdmin or Admin;

    public static bool CanEditUatAndRemarks(string? role) =>
        role is SuperAdmin or Admin or QA;

    public static bool CanUploadAllDocuments(string? role) =>
        role is SuperAdmin or Admin;

    public static bool CanUploadQaDocuments(string? role) =>
        role is SuperAdmin or Admin or QA;

    public static bool CanDelete(string? role) =>
        role == SuperAdmin;

    public static bool CanManageProjects(string? role) =>
        role == SuperAdmin;

    public static bool CanManageUsers(string? role) =>
        role == SuperAdmin;
}

public static class DocumentCategories
{
    public const string BrdDocument = "brdDocument";
    public const string ManDaysBreakdown = "manDaysBreakdown";
    public const string PurchaseOrder = "purchaseOrder";
    public const string SdDocument = "sdDocument";
    public const string TestCases = "testCases";
    public const string MopDocument = "mopDocument";
    public const string RemarksDocument = "remarksDocument";

    public static readonly string[] All =
    [
        BrdDocument,
        ManDaysBreakdown,
        PurchaseOrder,
        SdDocument,
        TestCases,
        MopDocument,
        RemarksDocument
    ];

    public static bool IsValid(string? category) =>
        !string.IsNullOrWhiteSpace(category) && All.Contains(category, StringComparer.Ordinal);

    public static bool IsRestrictedFinancial(string? category) =>
        category is ManDaysBreakdown or PurchaseOrder;

    public static bool IsQaUploadable(string? category) =>
        category is TestCases or RemarksDocument;
}

// --- Database Entities ---

public sealed class UserEntity
{
    public string Id { get; set; } = string.Empty;
    public string Username { get; set; } = string.Empty;
    public string NormalizedUsername { get; set; } = string.Empty;
    public string FullName { get; set; } = string.Empty;
    public string PasswordHash { get; set; } = string.Empty;
    public string Role { get; set; } = AppRoles.Team;
    public bool IsActive { get; set; } = true;
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
}

public sealed class ProjectEntity
{
    public string Id { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string Description { get; set; } = string.Empty;
    public string? CreatedByUserId { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
}

public sealed class ChangeRequestEntity
{
    public string Id { get; set; } = string.Empty;
    public string ProjectId { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string CrStatus { get; set; } = "Not Started";
    public decimal? ManDays { get; set; }
    public string SdStatus { get; set; } = "Not Started";
    public DateTime? DevKickOffDate { get; set; }
    public string DevelopmentStatus { get; set; } = "Not Started";
    public DateTime? UatDate { get; set; }
    public string UatStatus { get; set; } = "Not Started";
    public DateTime? ProductionDate { get; set; }
    public string Remarks { get; set; } = string.Empty;
    public string? CreatedByUserId { get; set; }
    public string? UpdatedByUserId { get; set; }
    public DateTime CreatedAt { get; set; }
    public DateTime UpdatedAt { get; set; }
}

public sealed class DocumentEntity
{
    public string Id { get; set; } = string.Empty;
    public string CrId { get; set; } = string.Empty;
    public string Category { get; set; } = string.Empty;
    public int VersionNumber { get; set; } = 1;
    public string FileName { get; set; } = string.Empty;
    public string StoredRelativePath { get; set; } = string.Empty;
    public string MimeType { get; set; } = "application/octet-stream";
    public long Size { get; set; }
    public string? UploadedByUserId { get; set; }
    public string? UploadedByUsername { get; set; }
    public DateTime UploadedAt { get; set; }
}

// --- API Request / Response DTOs ---

public sealed record LoginRequest(string Username, string Password);

public sealed record UserDto(
    string Id,
    string Username,
    string FullName,
    string Role,
    bool IsActive,
    string CreatedAt,
    string UpdatedAt
);

public sealed record LoginResponse(string Token, UserDto User);

public sealed record CreateUserRequest(
    string Username,
    string FullName,
    string Password,
    string Role
);

public sealed record UpdateUserRequest(
    string FullName,
    string Role,
    bool IsActive,
    string? NewPassword
);

public sealed record UpdateUserRoleRequest(string Role);

public sealed record UpdateUserStatusRequest(bool IsActive);

public sealed record ResetPasswordRequest(string NewPassword);

public sealed record ProjectBucketDto(
    string Id,
    string Name,
    string Code,
    string Description,
    string CreatedAt,
    string UpdatedAt
);

public sealed record SaveProjectBucketRequest(
    string Name,
    string Code,
    string? Description
);

public sealed record DocumentAttachmentDto(
    string Id,
    string Category,
    string FileName,
    string MimeType,
    long Size,
    int VersionNumber,
    string UploadedAt,
    string? UploadedBy
);

public sealed record ChangeRequestDto(
    string Id,
    string ProjectId,
    string Code,
    string Name,
    string CrStatus,
    List<DocumentAttachmentDto> BrdDocument,
    decimal? ManDays,
    List<DocumentAttachmentDto> ManDaysBreakdown,
    List<DocumentAttachmentDto> PurchaseOrder,
    List<DocumentAttachmentDto> SdDocument,
    string SdStatus,
    string? DevKickOffDate,
    string DevelopmentStatus,
    List<DocumentAttachmentDto> TestCases,
    string? UatDate,
    string UatStatus,
    string? ProductionDate,
    List<DocumentAttachmentDto> MopDocument,
    string Remarks,
    List<DocumentAttachmentDto> RemarksDocument,
    string CreatedAt,
    string UpdatedAt
);

public sealed class CreateCrRequest
{
    public string ProjectId { get; set; } = string.Empty;
    public string Code { get; set; } = string.Empty;
    public string Name { get; set; } = string.Empty;
    public string CrStatus { get; set; } = "Not Started";
    public decimal? ManDays { get; set; }
    public string SdStatus { get; set; } = "Not Started";
    public string? DevKickOffDate { get; set; }
    public string DevelopmentStatus { get; set; } = "Not Started";
    public string? UatDate { get; set; }
    public string UatStatus { get; set; } = "Not Started";
    public string? ProductionDate { get; set; }
    public string? Remarks { get; set; }
}

public sealed class PatchCrRequest
{
    public string? ProjectId { get; set; }
    public string? Code { get; set; }
    public string? Name { get; set; }
    public string? CrStatus { get; set; }
    public decimal? ManDays { get; set; }
    public bool ClearManDays { get; set; }
    public string? SdStatus { get; set; }
    public string? DevKickOffDate { get; set; }
    public bool ClearDevKickOffDate { get; set; }
    public string? DevelopmentStatus { get; set; }
    public string? UatDate { get; set; }
    public bool ClearUatDate { get; set; }
    public string? UatStatus { get; set; }
    public string? ProductionDate { get; set; }
    public bool ClearProductionDate { get; set; }
    public string? Remarks { get; set; }
}
