# Project & Change Request (CR) Management System — Phase 1 Prototype

A fully functional, client-side Angular + Angular Material prototype for validating the daily tracking workflow, layout, inline editing, document management, and dashboard analytics before backend development.

## Tech Stack

- **Angular 22** (Standalone Components, Signals, Reactive Forms, Lazy Feature Routes)
- **TypeScript**
- **Angular Material** + **SCSS** (compact enterprise light theme with bundled Inter & Material Icons)
- **IndexedDB** (`cr_tracking_prototype_db`) for persistent local storage of project records and binary document attachments
- **Browser File API** for uploading, previewing (PDF, Images, CSV, Text), replacing, and downloading attachments

## Running Locally

Double-click **`start-prototype.cmd`**, or run in PowerShell inside `D:\CR_Tracking\CR_Tracking_System`:

```powershell
# If node is not in global PATH, include Visual Studio's bundled Node.js:
$env:PATH = "C:\Program Files\Microsoft Visual Studio\18\Community\MSBuild\Microsoft\VisualStudio\NodeJs;$env:PATH"
npm start
```

Open **http://localhost:4200** in your browser. The app opens directly to the **Project Tracker** (`/tracker`).

## Key Screens

1. **Project Tracker (`/tracker` — Default Landing Screen)**:
   - Consolidated 12-column tracking table with sticky `Project Name` (left) and `Actions` (right) columns and horizontal scrolling.
   - Inline editing for Project Name, Project Status, Man-Days, SD Status, Dev Kick-Off Date, Development Status, UAT Status, Remarks, and all 3 document columns (`Purchase Order`, `SD Document`, `Test Cases`).
   - Instant search, multi-status filters, column sorting, CSV export, and sample data reset.
2. **Dashboard (`/dashboard`)**:
   - Dynamically computed KPIs (`Total Projects`, `In Progress`, `Completed`, `On Hold`, `Pending SD Sign-Off`, `Pending UAT`), document attachment coverage, phase distributions, and click-to-filter drill-down.
3. **Create / Edit Project (`/projects/new`, `/projects/:id/edit`)**:
   - Reactive form with validation and drag-and-drop / file picker document uploads for PO, SD Document, and Test Cases.
4. **Project Details (`/projects/:id`)**:
   - Optional structured single-project overview with delivery milestone tracker and full document preview/download/replace panel.
