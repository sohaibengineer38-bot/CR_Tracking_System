using System.Text;
using CrTracking.Api.Models;
using CrTracking.Api.Services;
using Dapper;

namespace CrTracking.Api.Data;

public sealed class DatabaseInitializer(
    IDbConnectionFactory dbFactory,
    IFileStorageService fileStorage,
    IConfiguration configuration,
    ILogger<DatabaseInitializer> logger)
{
    public async Task InitializeAsync()
    {
        await using var conn = dbFactory.CreateConnection();
        await conn.OpenAsync();

        await CreateTablesAsync(conn);
        await EnsureNewColumnsAsync(conn);
        var superAdminId = await EnsureSuperAdminAsync(conn);
        await SeedInitialSampleDataIfEmptyAsync(conn, superAdminId);
        await BackfillSampleTimelineDatesIfUnsetAsync(conn);
    }

    private static async Task EnsureNewColumnsAsync(System.Data.IDbConnection conn)
    {
        var hasUatDate = await conn.ExecuteScalarAsync<int>(
            """
            SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'change_requests' AND COLUMN_NAME = 'uat_date'
            """);

        if (hasUatDate == 0)
        {
            await conn.ExecuteAsync("ALTER TABLE change_requests ADD COLUMN uat_date DATE NULL AFTER development_status");
        }

        var hasProdDate = await conn.ExecuteScalarAsync<int>(
            """
            SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
            WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'change_requests' AND COLUMN_NAME = 'production_date'
            """);

        if (hasProdDate == 0)
        {
            await conn.ExecuteAsync("ALTER TABLE change_requests ADD COLUMN production_date DATE NULL AFTER uat_status");
        }
    }

    private static async Task BackfillSampleTimelineDatesIfUnsetAsync(System.Data.IDbConnection conn)
    {
        // Populate realistic UAT & Production dates on seeded sample CRs if they are still NULL (one-time)
        var anySet = await conn.ExecuteScalarAsync<int>(
            "SELECT COUNT(*) FROM change_requests WHERE uat_date IS NOT NULL OR production_date IS NOT NULL");
        if (anySet > 0) return;

        var updates = new (string Id, string? UatDate, string? ProdDate)[]
        {
            ("cr-ptml-001", "2026-09-25", "2026-10-08"),
            ("cr-ptml-002", "2026-12-05", "2026-12-20"), // Slipped UAT!
            ("cr-ptml-003", "2026-12-22", "2027-01-05"),
            ("cr-onic-002", "2026-12-08", "2026-12-18"), // Slipped UAT!
            ("cr-jazz-001", "2026-12-10", "2026-12-12"), // Slipped UAT & Prod!
            ("cr-jazz-002", "2026-12-24", "2027-01-08"),
            ("cr-erp-001",  "2026-10-18", "2026-11-01")
        };

        foreach (var (id, uat, prod) in updates)
        {
            await conn.ExecuteAsync(
                "UPDATE change_requests SET uat_date = @UatDate, production_date = @ProdDate WHERE id = @Id",
                new { Id = id, UatDate = uat, ProdDate = prod });
        }
    }

    private static async Task CreateTablesAsync(System.Data.IDbConnection conn)
    {
        const string ddl = """
            CREATE TABLE IF NOT EXISTS users (
                id VARCHAR(64) NOT NULL PRIMARY KEY,
                username VARCHAR(80) NOT NULL,
                normalized_username VARCHAR(80) NOT NULL,
                full_name VARCHAR(120) NOT NULL DEFAULT '',
                password_hash VARCHAR(255) NOT NULL,
                role VARCHAR(20) NOT NULL,
                is_active TINYINT(1) NOT NULL DEFAULT 1,
                created_at DATETIME(3) NOT NULL,
                updated_at DATETIME(3) NOT NULL,
                UNIQUE KEY uq_users_normalized_username (normalized_username)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

            CREATE TABLE IF NOT EXISTS projects (
                id VARCHAR(64) NOT NULL PRIMARY KEY,
                name VARCHAR(100) NOT NULL,
                code VARCHAR(20) NOT NULL,
                description VARCHAR(300) NOT NULL DEFAULT '',
                created_by_user_id VARCHAR(64) NULL,
                created_at DATETIME(3) NOT NULL,
                updated_at DATETIME(3) NOT NULL,
                UNIQUE KEY uq_projects_code (code),
                KEY idx_projects_created_at (created_at),
                CONSTRAINT fk_projects_created_by FOREIGN KEY (created_by_user_id)
                    REFERENCES users(id) ON DELETE SET NULL
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

            CREATE TABLE IF NOT EXISTS change_requests (
                id VARCHAR(64) NOT NULL PRIMARY KEY,
                project_id VARCHAR(64) NOT NULL,
                code VARCHAR(40) NOT NULL,
                name VARCHAR(200) NOT NULL,
                cr_status VARCHAR(30) NOT NULL DEFAULT 'Not Started',
                man_days DECIMAL(10,2) NULL,
                sd_status VARCHAR(30) NOT NULL DEFAULT 'Not Started',
                dev_kick_off_date DATE NULL,
                development_status VARCHAR(30) NOT NULL DEFAULT 'Not Started',
                uat_status VARCHAR(30) NOT NULL DEFAULT 'Not Started',
                remarks TEXT NOT NULL,
                created_by_user_id VARCHAR(64) NULL,
                updated_by_user_id VARCHAR(64) NULL,
                created_at DATETIME(3) NOT NULL,
                updated_at DATETIME(3) NOT NULL,
                KEY idx_cr_project_id (project_id),
                KEY idx_cr_created_at (created_at),
                CONSTRAINT fk_cr_project FOREIGN KEY (project_id)
                    REFERENCES projects(id) ON DELETE CASCADE,
                CONSTRAINT fk_cr_created_by FOREIGN KEY (created_by_user_id)
                    REFERENCES users(id) ON DELETE SET NULL,
                CONSTRAINT fk_cr_updated_by FOREIGN KEY (updated_by_user_id)
                    REFERENCES users(id) ON DELETE SET NULL
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

            CREATE TABLE IF NOT EXISTS documents (
                id VARCHAR(64) NOT NULL PRIMARY KEY,
                cr_id VARCHAR(64) NOT NULL,
                category VARCHAR(40) NOT NULL,
                version_number INT NOT NULL DEFAULT 1,
                file_name VARCHAR(255) NOT NULL,
                stored_relative_path VARCHAR(500) NOT NULL,
                mime_type VARCHAR(120) NOT NULL DEFAULT 'application/octet-stream',
                size BIGINT NOT NULL DEFAULT 0,
                uploaded_by_user_id VARCHAR(64) NULL,
                uploaded_at DATETIME(3) NOT NULL,
                KEY idx_docs_cr_cat (cr_id, category),
                CONSTRAINT fk_docs_cr FOREIGN KEY (cr_id)
                    REFERENCES change_requests(id) ON DELETE CASCADE,
                CONSTRAINT fk_docs_uploaded_by FOREIGN KEY (uploaded_by_user_id)
                    REFERENCES users(id) ON DELETE SET NULL
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

            CREATE TABLE IF NOT EXISTS audit_logs (
                id VARCHAR(64) NOT NULL PRIMARY KEY,
                entity_type VARCHAR(40) NOT NULL,
                entity_id VARCHAR(64) NOT NULL,
                action VARCHAR(40) NOT NULL,
                performed_by_user_id VARCHAR(64) NULL,
                summary VARCHAR(500) NOT NULL,
                created_at DATETIME(3) NOT NULL,
                KEY idx_audit_created_at (created_at)
            ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
            """;

        await conn.ExecuteAsync(ddl);
    }

    private async Task<string> EnsureSuperAdminAsync(System.Data.IDbConnection conn)
    {
        var username = (configuration["SeedSuperAdmin:Username"] ?? "sohaib.qamar").Trim();
        var normalized = username.ToLowerInvariant();
        var existingId = await conn.QueryFirstOrDefaultAsync<string>(
            "SELECT id FROM users WHERE normalized_username = @Normalized",
            new { Normalized = normalized });

        if (!string.IsNullOrEmpty(existingId))
        {
            return existingId;
        }

        var fullName = (configuration["SeedSuperAdmin:FullName"] ?? "Sohaib Qamar").Trim();
        var initialPassword = configuration["SeedSuperAdmin:InitialPassword"] ?? "Aksa@1234";
        var id = Guid.NewGuid().ToString();
        var now = DateTime.UtcNow;

        await conn.ExecuteAsync(
            """
            INSERT INTO users (id, username, normalized_username, full_name, password_hash, role, is_active, created_at, updated_at)
            VALUES (@Id, @Username, @NormalizedUsername, @FullName, @PasswordHash, @Role, 1, @Now, @Now)
            """,
            new
            {
                Id = id,
                Username = username,
                NormalizedUsername = normalized,
                FullName = fullName,
                PasswordHash = BCrypt.Net.BCrypt.HashPassword(initialPassword),
                Role = AppRoles.SuperAdmin,
                Now = now
            });

        logger.LogInformation("Seeded initial SuperAdmin account '{Username}'", username);
        return id;
    }

    private async Task SeedInitialSampleDataIfEmptyAsync(System.Data.IDbConnection conn, string superAdminId)
    {
        var existingProjectCount = await conn.ExecuteScalarAsync<int>("SELECT COUNT(*) FROM projects");
        if (existingProjectCount > 0)
        {
            return;
        }

        var projects = new[]
        {
            new ProjectEntity
            {
                Id = "bucket-ptml",
                Name = "PTML",
                Code = "PTML",
                Description = "PTML GSM Flows, BVS & Core Telco Change Requests",
                CreatedByUserId = superAdminId,
                CreatedAt = new DateTime(2026, 7, 1, 8, 0, 0, DateTimeKind.Utc),
                UpdatedAt = new DateTime(2026, 12, 6, 10, 0, 0, DateTimeKind.Utc)
            },
            new ProjectEntity
            {
                Id = "bucket-onic",
                Name = "ONIC",
                Code = "ONIC",
                Description = "ONIC Digital Telco Onboarding, Portal & Billing CRs",
                CreatedByUserId = superAdminId,
                CreatedAt = new DateTime(2026, 7, 15, 8, 0, 0, DateTimeKind.Utc),
                UpdatedAt = new DateTime(2026, 12, 5, 15, 0, 0, DateTimeKind.Utc)
            },
            new ProjectEntity
            {
                Id = "bucket-jazz",
                Name = "JAZZ",
                Code = "JAZZ",
                Description = "JAZZ Retailer MDM, KYC & Settlement Enhancements",
                CreatedByUserId = superAdminId,
                CreatedAt = new DateTime(2026, 8, 1, 8, 0, 0, DateTimeKind.Utc),
                UpdatedAt = new DateTime(2026, 12, 4, 9, 50, 0, DateTimeKind.Utc)
            },
            new ProjectEntity
            {
                Id = "bucket-erp",
                Name = "Enterprise Core",
                Code = "ERP",
                Description = "Internal ERP, HRMS, Audit & Data Warehouse CRs",
                CreatedByUserId = superAdminId,
                CreatedAt = new DateTime(2026, 8, 15, 8, 0, 0, DateTimeKind.Utc),
                UpdatedAt = new DateTime(2026, 12, 6, 12, 10, 0, DateTimeKind.Utc)
            }
        };

        const string insertProjectSql = """
            INSERT INTO projects (id, name, code, description, created_by_user_id, created_at, updated_at)
            VALUES (@Id, @Name, @Code, @Description, @CreatedByUserId, @CreatedAt, @UpdatedAt)
            """;

        foreach (var p in projects)
        {
            await conn.ExecuteAsync(insertProjectSql, p);
        }

        var crs = new[]
        {
            // PTML
            new ChangeRequestEntity
            {
                Id = "cr-ptml-004", ProjectId = "bucket-ptml", Code = "PTML-CR-004",
                Name = "BVS Biometric SIM Issuance UI Revamp", CrStatus = "Not Started", ManDays = 22,
                SdStatus = "Not Started", DevKickOffDate = null, DevelopmentStatus = "Not Started", UatStatus = "Not Started",
                Remarks = "Commercial effort (22 MD) approved by PTML Business. Awaiting Procurement PO.",
                CreatedByUserId = superAdminId, UpdatedByUserId = superAdminId,
                CreatedAt = new DateTime(2026, 12, 6, 9, 20, 0, DateTimeKind.Utc),
                UpdatedAt = new DateTime(2026, 12, 6, 12, 10, 0, DateTimeKind.Utc)
            },
            new ChangeRequestEntity
            {
                Id = "cr-ptml-003", ProjectId = "bucket-ptml", Code = "PTML-CR-003",
                Name = "GSM Geo-Fencing Validation for Retailer Sales", CrStatus = "In Progress", ManDays = 34,
                SdStatus = "In Review", DevKickOffDate = null, DevelopmentStatus = "Not Started", UatStatus = "Not Started",
                Remarks = "SD v1.1 shared with PTML Solutions & Security team; minor GPS tolerance query open.",
                CreatedByUserId = superAdminId, UpdatedByUserId = superAdminId,
                CreatedAt = new DateTime(2026, 11, 18, 9, 0, 0, DateTimeKind.Utc),
                UpdatedAt = new DateTime(2026, 12, 5, 17, 0, 0, DateTimeKind.Utc)
            },
            new ChangeRequestEntity
            {
                Id = "cr-ptml-002", ProjectId = "bucket-ptml", Code = "PTML-CR-002",
                Name = "Handler Creation & Approval Workflow Automation", CrStatus = "In Progress", ManDays = 28,
                SdStatus = "Signed Off", DevKickOffDate = new DateTime(2026, 11, 9), DevelopmentStatus = "Completed", UatStatus = "Pending UAT",
                Remarks = "SIT signed off. Staging credentials shared with PTML Operations for UAT execution.",
                CreatedByUserId = superAdminId, UpdatedByUserId = superAdminId,
                CreatedAt = new DateTime(2026, 10, 10, 9, 15, 0, DateTimeKind.Utc),
                UpdatedAt = new DateTime(2026, 12, 6, 10, 30, 0, DateTimeKind.Utc)
            },
            new ChangeRequestEntity
            {
                Id = "cr-ptml-001", ProjectId = "bucket-ptml", Code = "PTML-CR-001",
                Name = "Core GSM Provisioning API Gateway Upgrade", CrStatus = "Completed", ManDays = 45,
                SdStatus = "Signed Off", DevKickOffDate = new DateTime(2026, 8, 10), DevelopmentStatus = "Completed", UatStatus = "Signed Off",
                Remarks = "Deployed to production on 08 Oct. Post-release hypercare completed with zero P1 defects.",
                CreatedByUserId = superAdminId, UpdatedByUserId = superAdminId,
                CreatedAt = new DateTime(2026, 7, 10, 8, 0, 0, DateTimeKind.Utc),
                UpdatedAt = new DateTime(2026, 10, 12, 16, 40, 0, DateTimeKind.Utc)
            },
            // ONIC
            new ChangeRequestEntity
            {
                Id = "cr-onic-003", ProjectId = "bucket-onic", Code = "ONIC-CR-003",
                Name = "eSIM Instant Activation & QR Provisioning", CrStatus = "In Progress", ManDays = 40,
                SdStatus = "In Preparation", DevKickOffDate = null, DevelopmentStatus = "Not Started", UatStatus = "Not Started",
                Remarks = "PO received. Solution Architect drafting SM-DP+ callback & QR generation sequence.",
                CreatedByUserId = superAdminId, UpdatedByUserId = superAdminId,
                CreatedAt = new DateTime(2026, 11, 22, 8, 45, 0, DateTimeKind.Utc),
                UpdatedAt = new DateTime(2026, 12, 5, 15, 15, 0, DateTimeKind.Utc)
            },
            new ChangeRequestEntity
            {
                Id = "cr-onic-002", ProjectId = "bucket-onic", Code = "ONIC-CR-002",
                Name = "Customer Portal SSO & MFA Rollout", CrStatus = "In Progress", ManDays = 32,
                SdStatus = "Signed Off", DevKickOffDate = new DateTime(2026, 10, 19), DevelopmentStatus = "Code Review", UatStatus = "Pending UAT",
                Remarks = "Code review closing this week; InfoSec & ONIC Digital UAT scheduled for Monday.",
                CreatedByUserId = superAdminId, UpdatedByUserId = superAdminId,
                CreatedAt = new DateTime(2026, 9, 18, 9, 0, 0, DateTimeKind.Utc),
                UpdatedAt = new DateTime(2026, 12, 4, 11, 20, 0, DateTimeKind.Utc)
            },
            new ChangeRequestEntity
            {
                Id = "cr-onic-001", ProjectId = "bucket-onic", Code = "ONIC-CR-001",
                Name = "Tiered Data Bundle Promo Engine", CrStatus = "On Hold", ManDays = 26,
                SdStatus = "In Review", DevKickOffDate = null, DevelopmentStatus = "On Hold", UatStatus = "Not Started",
                Remarks = "Paused pending Q1 pricing policy revision from Commercial team.",
                CreatedByUserId = superAdminId, UpdatedByUserId = superAdminId,
                CreatedAt = new DateTime(2026, 9, 2, 9, 0, 0, DateTimeKind.Utc),
                UpdatedAt = new DateTime(2026, 11, 20, 16, 30, 0, DateTimeKind.Utc)
            },
            // JAZZ
            new ChangeRequestEntity
            {
                Id = "cr-jazz-003", ProjectId = "bucket-jazz", Code = "JAZZ-CR-003",
                Name = "Cash-In / Cash-Out Fraud Velocity Limits", CrStatus = "In Progress", ManDays = 24,
                SdStatus = "Signed Off", DevKickOffDate = new DateTime(2026, 12, 8), DevelopmentStatus = "Not Started", UatStatus = "Not Started",
                Remarks = "SD formally signed off by Risk & Compliance. Backend squad starting Sprint 1.",
                CreatedByUserId = superAdminId, UpdatedByUserId = superAdminId,
                CreatedAt = new DateTime(2026, 11, 10, 14, 0, 0, DateTimeKind.Utc),
                UpdatedAt = new DateTime(2026, 12, 6, 17, 0, 0, DateTimeKind.Utc)
            },
            new ChangeRequestEntity
            {
                Id = "cr-jazz-002", ProjectId = "bucket-jazz", Code = "JAZZ-CR-002",
                Name = "Retailer MDM Device Telemetry Sync", CrStatus = "In Progress", ManDays = 30,
                SdStatus = "Signed Off", DevKickOffDate = new DateTime(2026, 11, 2), DevelopmentStatus = "In Progress", UatStatus = "Not Started",
                Remarks = "Sprint 2 underway (65% complete). QA drafting device offline-queue test suite.",
                CreatedByUserId = superAdminId, UpdatedByUserId = superAdminId,
                CreatedAt = new DateTime(2026, 10, 3, 10, 30, 0, DateTimeKind.Utc),
                UpdatedAt = new DateTime(2026, 12, 5, 14, 0, 0, DateTimeKind.Utc)
            },
            new ChangeRequestEntity
            {
                Id = "cr-jazz-001", ProjectId = "bucket-jazz", Code = "JAZZ-CR-001",
                Name = "Agent Commission Settlement Reconciliation", CrStatus = "In Progress", ManDays = 16,
                SdStatus = "Signed Off", DevKickOffDate = new DateTime(2026, 11, 10), DevelopmentStatus = "Completed", UatStatus = "In Progress",
                Remarks = "Finance team validating 14 of 18 settlement edge cases. Target sign-off this Friday.",
                CreatedByUserId = superAdminId, UpdatedByUserId = superAdminId,
                CreatedAt = new DateTime(2026, 9, 25, 8, 0, 0, DateTimeKind.Utc),
                UpdatedAt = new DateTime(2026, 12, 7, 9, 15, 0, DateTimeKind.Utc)
            },
            // Enterprise Core
            new ChangeRequestEntity
            {
                Id = "cr-erp-002", ProjectId = "bucket-erp", Code = "ERP-CR-002",
                Name = "Data Warehouse Daily ETL Partitioning", CrStatus = "Not Started", ManDays = 15,
                SdStatus = "Not Started", DevKickOffDate = null, DevelopmentStatus = "Not Started", UatStatus = "Not Started",
                Remarks = "Newly initiated CR from BI Operations to cut overnight ETL batch window by 40%.",
                CreatedByUserId = superAdminId, UpdatedByUserId = superAdminId,
                CreatedAt = new DateTime(2026, 12, 5, 9, 20, 0, DateTimeKind.Utc),
                UpdatedAt = new DateTime(2026, 12, 6, 12, 10, 0, DateTimeKind.Utc)
            },
            new ChangeRequestEntity
            {
                Id = "cr-erp-001", ProjectId = "bucket-erp", Code = "ERP-CR-001",
                Name = "Legacy SSRS Reporting Server Decommission", CrStatus = "Completed", ManDays = 20,
                SdStatus = "Signed Off", DevKickOffDate = new DateTime(2026, 9, 1), DevelopmentStatus = "Completed", UatStatus = "Signed Off",
                Remarks = "All 42 scheduled SSRS reports migrated to Power BI cluster; legacy VM archived.",
                CreatedByUserId = superAdminId, UpdatedByUserId = superAdminId,
                CreatedAt = new DateTime(2026, 8, 1, 9, 30, 0, DateTimeKind.Utc),
                UpdatedAt = new DateTime(2026, 11, 3, 14, 25, 0, DateTimeKind.Utc)
            }
        };

        const string insertCrSql = """
            INSERT INTO change_requests (
                id, project_id, code, name, cr_status, man_days, sd_status, dev_kick_off_date,
                development_status, uat_status, remarks, created_by_user_id, updated_by_user_id, created_at, updated_at
            ) VALUES (
                @Id, @ProjectId, @Code, @Name, @CrStatus, @ManDays, @SdStatus, @DevKickOffDate,
                @DevelopmentStatus, @UatStatus, @Remarks, @CreatedByUserId, @UpdatedByUserId, @CreatedAt, @UpdatedAt
            )
            """;

        foreach (var cr in crs)
        {
            await conn.ExecuteAsync(insertCrSql, cr);

            // Seed sample BRD & Effort Breakdown for every CR
            await SeedDocAsync(conn, cr.Id, DocumentCategories.BrdDocument, 1, $"BRD_{cr.Code}_v1.0.pdf",
                CreateSamplePdf($"BRD - {cr.Code}", $"Change Request: {cr.Name}"), "application/pdf", superAdminId, cr.CreatedAt.AddHours(1));

            await SeedDocAsync(conn, cr.Id, DocumentCategories.ManDaysBreakdown, 1, $"Effort_{cr.Code}_{cr.ManDays ?? 10}MD.csv",
                CreateEffortCsv(cr.Code, (int)(cr.ManDays ?? 10)), "text/csv", superAdminId, cr.CreatedAt.AddHours(2));

            if (cr.Code is "PTML-CR-004")
            {
                await SeedDocAsync(conn, cr.Id, DocumentCategories.BrdDocument, 2, $"BRD_{cr.Code}_v1.1.pdf",
                    CreateSamplePdf($"BRD v1.1 - {cr.Code}", $"Revised scope for {cr.Name}"), "application/pdf", superAdminId, cr.UpdatedAt);
            }

            if (cr.Code is not ("PTML-CR-004" or "ERP-CR-002"))
            {
                await SeedDocAsync(conn, cr.Id, DocumentCategories.PurchaseOrder, 1, $"PO_{cr.Code}.pdf",
                    CreateSamplePdf($"Purchase Order - {cr.Code}", $"Approved PO for {cr.Name}"), "application/pdf", superAdminId, cr.CreatedAt.AddDays(2));
            }

            if (cr.SdStatus is "In Review" or "Signed Off")
            {
                await SeedDocAsync(conn, cr.Id, DocumentCategories.SdDocument, 1, $"SD_{cr.Code}_v1.0.pdf",
                    CreateSamplePdf($"Solution Design - {cr.Code}", $"Architecture & spec for {cr.Name}"), "application/pdf", superAdminId, cr.CreatedAt.AddDays(5));
            }

            if (cr.UatStatus is "Pending UAT" or "In Progress" or "Signed Off")
            {
                await SeedDocAsync(conn, cr.Id, DocumentCategories.TestCases, 1, $"TC_{cr.Code}_UAT.csv",
                    CreateTestCasesCsv(cr.Code, cr.Name), "text/csv", superAdminId, cr.UpdatedAt.AddDays(-1));
            }
        }

        logger.LogInformation("Seeded 4 sample Projects and 12 Change Requests into MySQL.");
    }

    private async Task SeedDocAsync(
        System.Data.IDbConnection conn,
        string crId,
        string category,
        int versionNumber,
        string fileName,
        byte[] bytes,
        string mimeType,
        string userId,
        DateTime uploadedAt)
    {
        var relativePath = await fileStorage.SaveBytesAsync(crId, fileName, bytes);
        await conn.ExecuteAsync(
            """
            INSERT INTO documents (id, cr_id, category, version_number, file_name, stored_relative_path, mime_type, size, uploaded_by_user_id, uploaded_at)
            VALUES (@Id, @CrId, @Category, @VersionNumber, @FileName, @StoredRelativePath, @MimeType, @Size, @UploadedByUserId, @UploadedAt)
            """,
            new
            {
                Id = Guid.NewGuid().ToString(),
                CrId = crId,
                Category = category,
                VersionNumber = versionNumber,
                FileName = fileName,
                StoredRelativePath = relativePath,
                MimeType = mimeType,
                Size = bytes.LongLength,
                UploadedByUserId = userId,
                UploadedAt = uploadedAt
            });
    }

    private static byte[] CreateSamplePdf(string title, string subtitle)
    {
        static string Esc(string s) => s.Replace("\\", "\\\\").Replace("(", "\\(").Replace(")", "\\)");
        var stream = $"BT\n/F1 15 Tf\n48 760 Td\n({Esc(title)}) Tj\n/F1 11 Tf\n0 -24 Td\n({Esc(subtitle)}) Tj\n0 -20 Td\n(Stored in MySQL + Local Server Disk Storage.) Tj\nET";
        var objects = new[]
        {
            "1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n",
            "2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n",
            "3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>\nendobj\n",
            "4 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n",
            $"5 0 obj\n<< /Length {stream.Length} >>\nstream\n{stream}\nendstream\nendobj\n"
        };

        var sb = new StringBuilder("%PDF-1.4\n");
        var offsets = new List<int> { 0 };
        foreach (var obj in objects)
        {
            offsets.Add(sb.Length);
            sb.Append(obj);
        }

        var xref = sb.Length;
        sb.Append($"xref\n0 {objects.Length + 1}\n0000000000 65535 f \n");
        for (var i = 1; i < offsets.Count; i++)
        {
            sb.Append($"{offsets[i]:D10} 00000 n \n");
        }
        sb.Append($"trailer\n<< /Size {objects.Length + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF");
        return Encoding.ASCII.GetBytes(sb.ToString());
    }

    private static byte[] CreateEffortCsv(string crCode, int totalMd)
    {
        var analysis = Math.Max(1, (int)Math.Round(totalMd * 0.15));
        var backend = Math.Max(1, (int)Math.Round(totalMd * 0.40));
        var frontend = Math.Max(1, (int)Math.Round(totalMd * 0.25));
        var qa = Math.Max(1, (int)Math.Round(totalMd * 0.15));
        var deploy = Math.Max(1, totalMd - analysis - backend - frontend - qa);
        var csv = string.Join('\n',
            "Phase,CR Code,Role,Estimated Man-Days,Notes",
            $"Analysis & BRD,{crCode},Business Analyst,{analysis},Requirements & impact analysis",
            $"Backend / API,{crCode},Backend Engineer,{backend},Services MySQL schema & integration",
            $"Frontend / UI,{crCode},Frontend Engineer,{frontend},Angular screens & validations",
            $"QA & UAT,{crCode},QA Engineer,{qa},Test cases SIT & UAT support",
            $"Deployment,{crCode},Release Engineer,{deploy},Staging cutover & release",
            $"TOTAL,{crCode},All Streams,{analysis + backend + frontend + qa + deploy},Approved estimate");
        return Encoding.UTF8.GetBytes(csv);
    }

    private static byte[] CreateTestCasesCsv(string crCode, string crName)
    {
        var csv = string.Join('\n',
            "Test Case ID,CR Code,Scenario,Expected Result,Priority,Status",
            $"TC-001,{crCode},Verify role access and authentication,Authorized access succeeds cleanly,High,Passed",
            $"TC-002,{crCode},Verify core workflow for {crName.Replace(',', ' ')},Record saved and audit logged,Critical,Passed",
            $"TC-003,{crCode},Validate negative inputs & edge cases,Clear validation messages displayed,Medium,Pending");
        return Encoding.UTF8.GetBytes(csv);
    }
}
