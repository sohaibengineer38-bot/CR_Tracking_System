# Phase 2 Implementation Plan — Backend, Roles & Multi-User Deployment

This plan captures your approved Phase 1 prototype scope and translates your Phase 2 business, role, security, and hosting requirements into a clear, step-by-step architecture before writing backend code.

---

## 1. Recommended Technology Stack

Because you already have **Visual Studio** and **Microsoft SQL Server** installed on your office PC and want easy migration to cloud hosting later:

| Layer | Technology | Why It Fits Your Setup |
|---|---|---|
| **Frontend** | Angular 22 + Angular Material (existing Phase 1 app) | Zero UI rewrite — replace IndexedDB calls in `ProjectStoreService` with HTTP API calls. |
| **Backend API** | **ASP.NET Core Web API (.NET 8 / .NET 9, C#)** | Runs natively on your Windows Office PC (IIS / Windows Service) **and** on any Linux/Windows Cloud VPS. |
| **Database** | **Microsoft SQL Server** (Express / LocalDB on office PC) + EF Core | Already installed on your PC; clean Entity Framework Core migrations for easy backup & cloud migration. |
| **Authentication** | **JWT Bearer Auth** + **BCrypt / ASP.NET PasswordHasher** | Stateless, secure login via `username` (case-insensitive) + password; passwords are never stored in plain text. |
| **File Storage** | Local server disk folder behind `IFileStorageService` | Stores unlimited file versions per CR cleanly on disk today; swappable to cloud/VPS storage later without changing business code. |

> **Important Hosting Note (Office PC → Cloud Later):**
> Standard cheap *shared hosting* plans on GoDaddy/Hostinger usually only support PHP + MySQL. When you move from your Office PC to the cloud later, choose a **VPS plan** (e.g., Hostinger KVM VPS or GoDaddy VPS) or a **Windows ASP.NET Hosting** plan — both run Angular + ASP.NET Core + SQL Server cleanly.

---

## 2. User Management & Role-Based Access Control (RBAC)

### Initial Seeded Account
- **Username:** `sohaib.qamar` *(case-insensitive login: `Sohaib.Qamar`, `SOHAIB.QAMAR`, and `sohaib.qamar` all match via `NormalizedUsername`)*
- **Initial Password:** `Aksa@1234` *(seeded on first backend startup as a salted cryptographic hash; never stored as plain text)*
- **Role:** `SuperAdmin`

### Permissions Matrix

| Capability | Super Admin | Admin | QA | Team |
|---|:---:|:---:|:---:|:---:|
| Log in & view Projects / CRs / Dashboard | Yes | Yes | Yes | Yes |
| **View Man-Days & Effort Breakdown docs** | **Yes** | **Yes** | **Hidden** | **Hidden** |
| **View Purchase Order docs** | **Yes** | **Yes** | **Hidden** | **Hidden** |
| Create / Edit / Delete **Projects** | Yes | No | No | No |
| Create / Edit **CRs** (fields & statuses) | Yes | Yes | UAT Status & Remarks only | No |
| Delete **CRs** | Yes | No | No | No |
| Upload **BRD, Effort Breakdown, PO, SD** docs | Yes | Yes | No | No |
| Upload **Test Cases** docs | Yes | Yes | **Yes** | No |
| Delete **Documents** | Yes | No | No | No |
| Download / Preview visible documents | Yes | Yes | Yes (non-restricted) | Yes (non-restricted) |
| **Create Users & Assign Roles** | **Yes** | No | No | No |
| **Set / Reset User Passwords** | **Yes** | No | No | No |

### Server-Side Field Security (Critical)
Hiding Man-Days and Purchase Orders only in Angular is not enough because someone could inspect browser network responses. In Phase 2:
- For `QA` and `Team` roles, the Backend API will return `manDays: null`, `manDaysBreakdown: []`, and `purchaseOrder: []`, **and** reject direct document download URLs for `manDaysBreakdown` and `purchaseOrder` with `403 Forbidden`.
- On the Dashboard API, effort totals (`totalManDays`, `inProgressManDays`, `completedManDays`) and PO/Effort document counts will also be masked for `QA` and `Team`.
- In Angular, the UI will also hide the **Man-Days** and **Purchase Order** columns cleanly for `QA` and `Team`, and hide restricted buttons (Delete, New Project, Upload, User Management) based on the logged-in user's role.

---

## 3. Database Schema (SQL Server)

```
Projects (1) ──────────< (Many) ChangeRequests (1) ──────────< (Many) Documents
                                      │
Users (1) ────────────────────────────┴──────────────────────< (Many) AuditLogs
```

### `Users`
| Column | Type | Notes |
|---|---|---|
| `Id` | `UNIQUEIDENTIFIER` (PK) | Primary key |
| `Username` | `NVARCHAR(80)` | Display username, e.g. `sohaib.qamar` |
| `NormalizedUsername` | `NVARCHAR(80)` (UNIQUE) | Always lowercase (`sohaib.qamar`) for case-insensitive login |
| `FullName` | `NVARCHAR(120)` | Optional display name |
| `PasswordHash` | `NVARCHAR(500)` | Salted hash (BCrypt / PBKDF2) |
| `Role` | `NVARCHAR(20)` | `SuperAdmin`, `Admin`, `QA`, `Team` |
| `IsActive` | `BIT` | Allows disabling an account without breaking audit history |
| `CreatedAt`, `UpdatedAt` | `DATETIME2` | UTC timestamps |

### `Projects`
| Column | Type | Notes |
|---|---|---|
| `Id` | `UNIQUEIDENTIFIER` (PK) | Primary key |
| `Name` | `NVARCHAR(100)` | e.g. `PTML`, `ONIC`, `JAZZ` |
| `Code` | `NVARCHAR(20)` (UNIQUE) | Short prefix for CR codes |
| `Description` | `NVARCHAR(300)` | Optional program/client description |
| `CreatedByUserId` | `UNIQUEIDENTIFIER` (FK) | References `Users(Id)` |
| `CreatedAt`, `UpdatedAt` | `DATETIME2` | UTC timestamps |

### `ChangeRequests`
| Column | Type | Notes |
|---|---|---|
| `Id` | `UNIQUEIDENTIFIER` (PK) | Primary key |
| `ProjectId` | `UNIQUEIDENTIFIER` (FK) | References `Projects(Id)` |
| `Code` | `NVARCHAR(40)` (UNIQUE) | e.g. `PTML-CR-004` |
| `Name` | `NVARCHAR(200)` | CR title |
| `CrStatus` | `NVARCHAR(30)` | `Not Started`, `In Progress`, `On Hold`, `Completed`, `Cancelled` |
| `ManDays` | `DECIMAL(10,2)` (NULL) | Restricted to `SuperAdmin` & `Admin` |
| `SdStatus` | `NVARCHAR(30)` | `Not Started`, `In Preparation`, `In Review`, `Signed Off`, `N/A` |
| `DevKickOffDate` | `DATE` (NULL) | Nullable date |
| `DevelopmentStatus` | `NVARCHAR(30)` | `Not Started`, `In Progress`, `Code Review`, `Completed`, `Blocked`, `On Hold` |
| `UatStatus` | `NVARCHAR(30)` | `Not Started`, `Pending UAT`, `In Progress`, `Passed`, `Failed / Rework`, `Signed Off` |
| `Remarks` | `NVARCHAR(2000)` | Delivery notes |
| `CreatedByUserId`, `UpdatedByUserId` | `UNIQUEIDENTIFIER` (FK) | Tracks creator & last editor |
| `CreatedAt`, `UpdatedAt` | `DATETIME2` | Ordered by `CreatedAt DESC` (newest CR on top) |

### `Documents`
| Column | Type | Notes |
|---|---|---|
| `Id` | `UNIQUEIDENTIFIER` (PK) | Primary key |
| `ChangeRequestId` | `UNIQUEIDENTIFIER` (FK) | References `ChangeRequests(Id)` |
| `Category` | `NVARCHAR(40)` | `brdDocument`, `manDaysBreakdown`, `purchaseOrder`, `sdDocument`, `testCases` |
| `VersionNumber` | `INT` | Auto-incremented per `(ChangeRequestId, Category)` (v1, v2, v3...) |
| `OriginalFileName` | `NVARCHAR(255)` | Original uploaded file name |
| `StoredRelativePath` | `NVARCHAR(500)` | Safe GUID path on disk (prevents filename collisions & path traversal) |
| `MimeType` | `NVARCHAR(120)` | Content type for preview/download |
| `SizeBytes` | `BIGINT` | File size (enforces configurable max size e.g. 25 MB/file) |
| `UploadedByUserId` | `UNIQUEIDENTIFIER` (FK) | Who uploaded this version |
| `UploadedAt` | `DATETIME2` | UTC timestamp |

### `AuditLogs` *(Lightweight History)*
- Records `EntityType`, `EntityId`, `Action` (`Created`, `Updated`, `Deleted`, `UploadedDocument`, `PasswordReset`), `PerformedByUserId`, `Summary`, `Timestamp`.

---

## 4. REST API Endpoints

### Auth
- `POST /api/auth/login` — Login with `{ username, password }` (case-insensitive username) → returns JWT token + current user profile & role.
- `GET /api/auth/me` — Returns logged-in user info & role.

### User Management (`SuperAdmin` only)
- `GET /api/users` — List all users, roles, and active status.
- `POST /api/users` — Create user (`username`, `fullName`, `password`, `role`).
- `PATCH /api/users/{id}/role` — Update user role or active status.
- `POST /api/users/{id}/reset-password` — Set/reset a user's password.

### Projects
- `GET /api/projects` — List all projects + CR counts *(All authenticated roles)*.
- `POST /api/projects` — Create new project bucket *(`SuperAdmin` only)*.
- `PUT /api/projects/{id}` — Edit project bucket *(`SuperAdmin` only)*.
- `DELETE /api/projects/{id}` — Delete project + CRs *(`SuperAdmin` only)*.

### Change Requests
- `GET /api/crs` — List CRs (supports `?projectId=...`, newest first; masks `manDays`, `manDaysBreakdown`, and `purchaseOrder` for `QA`/`Team`).
- `GET /api/crs/{id}` — Get single CR details (field-masked by role).
- `POST /api/crs` — Create CR *(`SuperAdmin`, `Admin`)*.
- `PATCH /api/crs/{id}` — Inline update or full edit *(`SuperAdmin`, `Admin`: all fields; `QA`: `uatStatus` and `remarks` only)*.
- `DELETE /api/crs/{id}` — Delete CR *(`SuperAdmin` only)*.

### Documents
- `POST /api/crs/{crId}/documents/{category}` — Upload 1 or multiple file versions (`multipart/form-data`):
  - `SuperAdmin`, `Admin`: all 5 categories.
  - `QA`: `testCases` only (`403 Forbidden` for any other category).
  - `Team`: `403 Forbidden`.
- `GET /api/documents/{docId}/download` — Stream file for preview/download (blocks `manDaysBreakdown` & `purchaseOrder` for `QA`/`Team` with `403`).
- `DELETE /api/documents/{docId}` — Delete a file version *(`SuperAdmin` only)*.

### Dashboard
- `GET /api/dashboard/summary` — Single unified portfolio KPIs, per-project summary rows, and document coverage (strips commercial Man-Days/PO metrics for `QA`/`Team`).

---

## 5. Folder Structure for Phase 2

```text
D:\CR_Tracking\CR_Tracking_System\
├── frontend/  (or existing Angular root)
└── backend/
    └── CrTracking.Api/
        ├── Controllers/
        ├── Data/          (AppDbContext + Migrations + Seed SuperAdmin)
        ├── Models/        (Entities + Role-filtered DTOs)
        ├── Services/      (AuthService, FileStorageService, DashboardService)
        └── Storage/       (Uploaded CR documents grouped by project/CR ID)
```

---

## 6. Confirmed Phase 2 Rules

1. **User & Password Management:** Strictly **Super Admin only** (create users, assign roles, activate/disable accounts, and set/reset passwords).
2. **QA Role Scope:** Can view CRs (without Man-Days / Purchase Orders), **upload Test Cases**, and update **UAT Status** and **Remarks**.
3. **Document Expectations:** Minimum 4 files expected per CR (`BRD`, `Effort Breakdown`, `PO`, `SD`, plus `Test Cases`), with unlimited versions allowed per category.
4. **Deployment Path:** Local Windows Office PC first (SQL Server + local disk storage), architected cleanly to move to a cloud VPS (Hostinger / GoDaddy) later.
