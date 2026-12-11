import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MatTableModule } from '@angular/material/table';
import { MatSortModule, Sort } from '@angular/material/sort';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatInputModule } from '@angular/material/input';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatSelectModule } from '@angular/material/select';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatProgressBarModule } from '@angular/material/progress-bar';
import {
  CR_STATUS_OPTIONS,
  ChangeRequestRecord,
  CrStatus,
  DEVELOPMENT_STATUS_OPTIONS,
  DOCUMENT_CATEGORY_LABELS,
  DevelopmentStatus,
  DocumentAttachmentMeta,
  DocumentCategory,
  ProjectBucket,
  SD_STATUS_OPTIONS,
  SdStatus,
  TrackerTabId,
  UAT_STATUS_OPTIONS,
  UatStatus,
  computeCrStats,
  isPendingSdSignOff,
  isPendingUat,
} from '../../core/models/project.model';
import { ProjectStoreService } from '../../core/services/project-store.service';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';
import { DocumentCellComponent } from '../../shared/components/document-cell/document-cell.component';
import {
  DocumentPreviewDialogComponent,
  DocumentPreviewDialogData,
} from '../../shared/components/document-preview-dialog/document-preview-dialog.component';
import {
  ConfirmDialogComponent,
  ConfirmDialogData,
} from '../../shared/components/confirm-dialog/confirm-dialog.component';
import {
  ProjectBucketDialogComponent,
  ProjectBucketDialogData,
  ProjectBucketDialogResult,
} from '../../shared/components/project-bucket-dialog/project-bucket-dialog.component';

type EditableField = 'name' | 'manDays' | 'remarks';

@Component({
  selector: 'app-project-tracker',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    MatTableModule,
    MatSortModule,
    MatButtonModule,
    MatIconModule,
    MatInputModule,
    MatFormFieldModule,
    MatSelectModule,
    MatMenuModule,
    MatTooltipModule,
    MatDialogModule,
    MatSnackBarModule,
    MatDatepickerModule,
    MatProgressBarModule,
    StatusBadgeComponent,
    DocumentCellComponent,
  ],
  templateUrl: './project-tracker.component.html',
  styleUrl: './project-tracker.component.scss',
})
export class ProjectTrackerComponent implements OnInit {
  protected readonly store = inject(ProjectStoreService);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);

  protected readonly displayedColumns: readonly string[] = [
    'name',
    'crStatus',
    'brdDocument',
    'manDays',
    'purchaseOrder',
    'sdDocument',
    'sdStatus',
    'devKickOffDate',
    'developmentStatus',
    'testCases',
    'uatStatus',
    'remarks',
    'actions',
  ];

  protected readonly crStatusOptions = CR_STATUS_OPTIONS;
  protected readonly sdStatusOptions = SD_STATUS_OPTIONS;
  protected readonly devStatusOptions = DEVELOPMENT_STATUS_OPTIONS;
  protected readonly uatStatusOptions = UAT_STATUS_OPTIONS;

  // Filter & sort signals
  protected readonly searchQuery = signal<string>('');
  protected readonly crStatusFilter = signal<CrStatus | 'ALL'>('ALL');
  protected readonly sdStatusFilter = signal<SdStatus | 'ALL' | 'PENDING_SIGNOFF'>('ALL');
  protected readonly uatStatusFilter = signal<UatStatus | 'ALL' | 'PENDING_UAT'>('ALL');
  protected readonly devStatusFilter = signal<DevelopmentStatus | 'ALL'>('ALL');
  protected readonly sortState = signal<Sort>({ active: '', direction: '' });

  // Inline edit state
  protected readonly editingCell = signal<{ id: string; field: EditableField } | null>(null);
  protected editingValue: string | number | null = '';

  protected readonly projectSummaries = this.store.projectSummaries;

  /** True when the "All Projects" overview tab is selected (instead of a CR list) */
  protected readonly isProjectsView = computed(
    () => this.store.activeProjectTabId() === 'PROJECTS'
  );

  protected readonly activeBucket = computed<ProjectBucket | null>(() => {
    const id = this.store.activeProjectTabId();
    if (id === 'ALL' || id === 'PROJECTS') return null;
    return this.store.getProjectBucketById(id) ?? null;
  });

  /** All CRs scoped to the active Project tab (or all CRs when ALL is active) */
  protected readonly tabCrs = computed<ChangeRequestRecord[]>(() => {
    const tabId = this.store.activeProjectTabId();
    const all = this.store.crs();
    if (tabId === 'ALL' || tabId === 'PROJECTS') return all;
    return all.filter((c) => c.projectId === tabId);
  });

  /** Live KPI strip stats calculated dynamically for the currently active Project tab */
  protected readonly tabStats = computed(() =>
    computeCrStats(this.tabCrs(), this.store.projectBuckets().length)
  );

  protected readonly hasActiveFilters = computed(
    () =>
      this.searchQuery().trim().length > 0 ||
      this.crStatusFilter() !== 'ALL' ||
      this.sdStatusFilter() !== 'ALL' ||
      this.uatStatusFilter() !== 'ALL' ||
      this.devStatusFilter() !== 'ALL'
  );

  protected readonly filteredCrs = computed<ChangeRequestRecord[]>(() => {
    const query = this.searchQuery().trim().toLowerCase();
    const statusFilter = this.crStatusFilter();
    const sdFilter = this.sdStatusFilter();
    const uatFilter = this.uatStatusFilter();
    const devFilter = this.devStatusFilter();
    const sort = this.sortState();

    const filtered = this.tabCrs().filter((cr) => {
      if (statusFilter !== 'ALL' && cr.crStatus !== statusFilter) return false;

      if (sdFilter === 'PENDING_SIGNOFF') {
        if (!isPendingSdSignOff(cr)) return false;
      } else if (sdFilter !== 'ALL' && cr.sdStatus !== sdFilter) {
        return false;
      }

      if (uatFilter === 'PENDING_UAT') {
        if (!isPendingUat(cr)) return false;
      } else if (uatFilter !== 'ALL' && cr.uatStatus !== uatFilter) {
        return false;
      }

      if (devFilter !== 'ALL' && cr.developmentStatus !== devFilter) return false;

      if (query) {
        const allDocNames = [
          ...cr.brdDocument,
          ...cr.manDaysBreakdown,
          ...cr.purchaseOrder,
          ...cr.sdDocument,
          ...cr.testCases,
        ].map((d) => d.fileName);

        const haystack = [
          this.store.getProjectName(cr.projectId),
          cr.code,
          cr.name,
          cr.remarks,
          cr.crStatus,
          cr.sdStatus,
          cr.developmentStatus,
          cr.uatStatus,
          ...allDocNames,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }

      return true;
    });

    if (!sort.active || !sort.direction) {
      return filtered;
    }

    const dir = sort.direction === 'asc' ? 1 : -1;
    return [...filtered].sort((a, b) => {
      switch (sort.active) {
        case 'name':
          return a.name.localeCompare(b.name) * dir;
        case 'crStatus':
          return a.crStatus.localeCompare(b.crStatus) * dir;
        case 'manDays':
          return ((a.manDays ?? -1) - (b.manDays ?? -1)) * dir;
        case 'sdStatus':
          return a.sdStatus.localeCompare(b.sdStatus) * dir;
        case 'devKickOffDate':
          return (a.devKickOffDate ?? '').localeCompare(b.devKickOffDate ?? '') * dir;
        case 'developmentStatus':
          return a.developmentStatus.localeCompare(b.developmentStatus) * dir;
        case 'uatStatus':
          return a.uatStatus.localeCompare(b.uatStatus) * dir;
        default:
          return 0;
      }
    });
  });

  protected readonly visibleManDays = computed(() =>
    this.filteredCrs().reduce((sum, cr) => sum + (cr.manDays ?? 0), 0)
  );

  ngOnInit(): void {
    const preset = this.store.consumePendingFilterPreset();
    if (preset) {
      if (preset.projectId !== undefined) {
        this.store.setActiveProjectTab(preset.projectId);
      }
      this.searchQuery.set(preset.search ?? '');
      this.crStatusFilter.set(preset.crStatus ?? 'ALL');
      this.sdStatusFilter.set(preset.sdStatus ?? 'ALL');
      this.uatStatusFilter.set(preset.uatStatus ?? 'ALL');
      this.devStatusFilter.set(preset.developmentStatus ?? 'ALL');
    }
  }

  // --- Project Tabs Management ---

  protected selectProjectTab(projectId: TrackerTabId): void {
    this.store.setActiveProjectTab(projectId);
  }

  protected openCreateProjectBucket(): void {
    const ref = this.dialog.open(ProjectBucketDialogComponent, {
      data: { mode: 'create' } satisfies ProjectBucketDialogData,
      panelClass: 'enterprise-dialog',
    });

    ref.afterClosed().subscribe(async (result?: ProjectBucketDialogResult) => {
      if (result) {
        const created = await this.store.createProjectBucket(result);
        this.notify(`Created project tab "${created.name}"`);
      }
    });
  }

  protected openEditProjectBucket(project: ProjectBucket): void {
    const ref = this.dialog.open(ProjectBucketDialogComponent, {
      data: { mode: 'edit', project } satisfies ProjectBucketDialogData,
      panelClass: 'enterprise-dialog',
    });

    ref.afterClosed().subscribe(async (result?: ProjectBucketDialogResult) => {
      if (result) {
        await this.store.updateProjectBucket(project.id, result);
        this.notify(`Updated project "${result.name}"`);
      }
    });
  }

  protected confirmDeleteProjectBucket(project: ProjectBucket): void {
    const count = this.store.crCountByProject()[project.id] ?? 0;
    const ref = this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: `Delete Project "${project.name}"`,
        message:
          count > 0
            ? `Permanently delete project "${project.name}" along with its ${count} Change Request${count === 1 ? '' : 's'} and attached documents?`
            : `Delete empty project tab "${project.name}"?`,
        confirmLabel: 'Delete Project',
        destructive: true,
      } satisfies ConfirmDialogData,
      panelClass: 'enterprise-dialog',
    });

    ref.afterClosed().subscribe(async (confirmed: boolean) => {
      if (confirmed) {
        await this.store.deleteProjectBucket(project.id);
        this.notify(`Deleted project "${project.name}"`);
      }
    });
  }

  // --- Filters & Sorting ---

  protected onSortChange(sort: Sort): void {
    this.sortState.set(sort);
  }

  protected clearFilters(): void {
    this.searchQuery.set('');
    this.crStatusFilter.set('ALL');
    this.sdStatusFilter.set('ALL');
    this.uatStatusFilter.set('ALL');
    this.devStatusFilter.set('ALL');
  }

  protected toggleQuickCrStatus(status: CrStatus): void {
    const next = this.crStatusFilter() === status ? 'ALL' : status;
    this.clearFilters();
    this.crStatusFilter.set(next);
  }

  protected toggleQuickPendingSd(): void {
    const next = this.sdStatusFilter() === 'PENDING_SIGNOFF' ? 'ALL' : 'PENDING_SIGNOFF';
    this.clearFilters();
    this.sdStatusFilter.set(next);
  }

  protected toggleQuickPendingUat(): void {
    const next = this.uatStatusFilter() === 'PENDING_UAT' ? 'ALL' : 'PENDING_UAT';
    this.clearFilters();
    this.uatStatusFilter.set(next);
  }

  // --- Inline text / numeric editing ---

  protected isEditing(id: string, field: EditableField): boolean {
    const current = this.editingCell();
    return current?.id === id && current?.field === field;
  }

  protected startEdit(cr: ChangeRequestRecord, field: EditableField): void {
    this.editingCell.set({ id: cr.id, field });
    if (field === 'name') {
      this.editingValue = cr.name;
    } else if (field === 'manDays') {
      this.editingValue = cr.manDays !== null ? String(cr.manDays) : '';
    } else {
      this.editingValue = cr.remarks;
    }
  }

  protected cancelEdit(): void {
    this.editingCell.set(null);
    this.editingValue = '';
  }

  protected async saveInlineEdit(cr: ChangeRequestRecord, field: EditableField): Promise<void> {
    if (!this.isEditing(cr.id, field)) return;

    const raw = this.editingValue;
    const rawStr = raw === null || raw === undefined ? '' : String(raw);
    this.editingCell.set(null);

    if (field === 'name') {
      const trimmed = rawStr.trim();
      if (!trimmed || trimmed === cr.name) return;
      await this.store.updateCr(cr.id, { name: trimmed });
      this.notify('CR name updated');
    } else if (field === 'manDays') {
      const trimmed = rawStr.trim();
      const parsed = trimmed === '' ? null : Number(trimmed);
      if (parsed !== null && (Number.isNaN(parsed) || parsed < 0)) {
        this.notify('Man-days must be a valid non-negative number');
        return;
      }
      if (parsed === cr.manDays) return;
      await this.store.updateCr(cr.id, { manDays: parsed });
      this.notify('Man-days updated');
    } else if (field === 'remarks') {
      const trimmed = rawStr.trim();
      if (trimmed === cr.remarks) return;
      await this.store.updateCr(cr.id, { remarks: trimmed });
      this.notify('Remarks saved');
    }
  }

  // --- Inline status updates ---

  protected async updateCrStatus(cr: ChangeRequestRecord, status: CrStatus): Promise<void> {
    if (cr.crStatus === status) return;
    await this.store.updateCr(cr.id, { crStatus: status });
    this.notify(`${cr.code} status set to ${status}`);
  }

  protected async updateSdStatus(cr: ChangeRequestRecord, status: SdStatus): Promise<void> {
    if (cr.sdStatus === status) return;
    await this.store.updateCr(cr.id, { sdStatus: status });
    this.notify(`${cr.code} SD status set to ${status}`);
  }

  protected async updateDevStatus(
    cr: ChangeRequestRecord,
    status: DevelopmentStatus
  ): Promise<void> {
    if (cr.developmentStatus === status) return;
    await this.store.updateCr(cr.id, { developmentStatus: status });
    this.notify(`${cr.code} development status set to ${status}`);
  }

  protected async updateUatStatus(cr: ChangeRequestRecord, status: UatStatus): Promise<void> {
    if (cr.uatStatus === status) return;
    await this.store.updateCr(cr.id, { uatStatus: status });
    this.notify(`${cr.code} UAT status set to ${status}`);
  }

  // --- Inline Dev Kick-Off Date ---

  protected parseIsoDate(dateStr: string | null): Date | null {
    if (!dateStr) return null;
    const [y, m, d] = dateStr.split('-').map(Number);
    if (!y || !m || !d) return null;
    return new Date(y, m - 1, d);
  }

  protected async onKickOffDatePicked(cr: ChangeRequestRecord, date: Date | null): Promise<void> {
    const formatted = date ? this.formatDateToIso(date) : null;
    if (formatted === cr.devKickOffDate) return;
    await this.store.updateCr(cr.id, { devKickOffDate: formatted });
    this.notify(
      formatted ? `${cr.code} dev kick-off date updated` : `${cr.code} dev kick-off date cleared`
    );
  }

  private formatDateToIso(date: Date): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  // --- Multi-file Document attachments ---

  protected async onDocumentUpload(
    cr: ChangeRequestRecord,
    category: DocumentCategory,
    files: File[]
  ): Promise<void> {
    if (files.length === 0) return;
    await this.store.uploadDocuments(cr.id, category, files);
    const label = DOCUMENT_CATEGORY_LABELS[category];
    this.notify(
      files.length === 1
        ? `${label} attached: ${files[0].name}`
        : `${files.length} files attached to ${label}`
    );
  }

  protected onDocumentPreview(
    cr: ChangeRequestRecord,
    category: DocumentCategory,
    doc: DocumentAttachmentMeta
  ): void {
    const data: DocumentPreviewDialogData = {
      meta: doc,
      allVersions: cr[category],
      crName: `${this.store.getProjectName(cr.projectId)} / ${cr.code} — ${cr.name}`,
      crId: cr.id,
      allowAddVersion: true,
    };
    this.dialog.open(DocumentPreviewDialogComponent, {
      data,
      panelClass: 'enterprise-dialog',
      maxWidth: '95vw',
    });
  }

  protected async onDocumentDownload(doc: DocumentAttachmentMeta): Promise<void> {
    const ok = await this.store.downloadDocument(doc.id);
    if (!ok) {
      this.notify('Could not locate document in local storage');
    }
  }

  protected onDocumentRemove(
    cr: ChangeRequestRecord,
    category: DocumentCategory,
    doc: DocumentAttachmentMeta
  ): void {
    const label = DOCUMENT_CATEGORY_LABELS[category];
    const ref = this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: `Remove ${label} File`,
        message: `Remove "${doc.fileName}" from "${cr.code} — ${cr.name}"? This deletes the file from local browser storage.`,
        confirmLabel: 'Remove',
        destructive: true,
      } satisfies ConfirmDialogData,
      panelClass: 'enterprise-dialog',
    });

    ref.afterClosed().subscribe(async (confirmed: boolean) => {
      if (confirmed) {
        await this.store.removeDocument(cr.id, category, doc.id);
        this.notify(`Removed ${doc.fileName}`);
      }
    });
  }

  // --- Row actions ---

  protected openCreateCr(): void {
    const active = this.activeBucket();
    if (active) {
      this.router.navigate(['/crs/new'], { queryParams: { projectId: active.id } });
    } else {
      this.router.navigate(['/crs/new']);
    }
  }

  protected openEditCr(cr: ChangeRequestRecord): void {
    this.router.navigate(['/crs', cr.id, 'edit']);
  }

  protected openDetails(cr: ChangeRequestRecord): void {
    this.router.navigate(['/crs', cr.id]);
  }

  protected confirmDeleteCr(cr: ChangeRequestRecord): void {
    const ref = this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: 'Delete Change Request',
        message: `Permanently delete "${cr.code} — ${cr.name}" and all of its attached documents from local storage?`,
        confirmLabel: 'Delete CR',
        destructive: true,
      } satisfies ConfirmDialogData,
      panelClass: 'enterprise-dialog',
    });

    ref.afterClosed().subscribe(async (confirmed: boolean) => {
      if (confirmed) {
        await this.store.deleteCr(cr.id);
        this.notify(`Deleted ${cr.code}`);
      }
    });
  }

  // --- Utilities ---

  protected exportCsv(): void {
    const rows = this.filteredCrs();
    const headers = [
      'Project',
      'CR Code',
      'CR Name',
      'CR Status',
      'BRD Documents',
      'Man-Days',
      'Effort Breakdown Docs',
      'Purchase Orders',
      'SD Documents',
      'SD Status',
      'Dev Kick-Off Date',
      'Development Status',
      'Test Cases',
      'UAT Status',
      'Remarks',
    ];

    const escape = (val: string | number | null | undefined) => {
      const str = val === null || val === undefined ? '' : String(val);
      return `"${str.replace(/"/g, '""')}"`;
    };

    const joinNames = (docs: DocumentAttachmentMeta[]) => docs.map((d) => d.fileName).join('; ');

    const csvLines = [
      headers.join(','),
      ...rows.map((cr) =>
        [
          this.store.getProjectName(cr.projectId),
          cr.code,
          cr.name,
          cr.crStatus,
          joinNames(cr.brdDocument),
          cr.manDays ?? '',
          joinNames(cr.manDaysBreakdown),
          joinNames(cr.purchaseOrder),
          joinNames(cr.sdDocument),
          cr.sdStatus,
          cr.devKickOffDate ?? '',
          cr.developmentStatus,
          joinNames(cr.testCases),
          cr.uatStatus,
          cr.remarks,
        ]
          .map(escape)
          .join(',')
      ),
    ];

    const scopeName = this.activeBucket()?.code ?? 'ALL_PROJECTS';
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `CR_Tracker_${scopeName}_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.notify(`Exported ${rows.length} CRs to CSV`);
  }

  protected confirmResetSampleData(): void {
    const ref = this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: 'Reset Sample Data',
        message:
          'Restore the 4 sample Projects (PTML, ONIC, JAZZ, Enterprise Core) and their 12 sample CRs? Any custom projects, CRs, or uploads saved in IndexedDB will be replaced.',
        confirmLabel: 'Reset Data',
        destructive: true,
      } satisfies ConfirmDialogData,
      panelClass: 'enterprise-dialog',
    });

    ref.afterClosed().subscribe(async (confirmed: boolean) => {
      if (confirmed) {
        this.clearFilters();
        await this.store.resetSampleData();
        this.notify('Sample projects & CRs restored');
      }
    });
  }

  private notify(message: string): void {
    this.snackBar.open(message, undefined, {
      duration: 2400,
      horizontalPosition: 'right',
      verticalPosition: 'bottom',
      panelClass: 'app-snackbar-success',
    });
  }
}
