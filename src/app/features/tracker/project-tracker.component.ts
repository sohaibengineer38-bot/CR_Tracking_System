import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpErrorResponse } from '@angular/common/http';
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
  getSlipReason,
  isPendingSdSignOff,
  isPendingUat,
  isTimelineSlipped,
} from '../../core/models/project.model';
import { ProjectStoreService } from '../../core/services/project-store.service';
import { AuthService } from '../../core/services/auth.service';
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
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);

  /** Hide Man-Days & Purchase Order columns for QA and Team roles */
  protected readonly displayedColumns = computed<readonly string[]>(() => {
    const base: string[] = ['name', 'crStatus', 'brdDocument'];
    if (this.auth.canViewFinancials()) {
      base.push('manDays', 'purchaseOrder');
    }
    base.push(
      'sdDocument',
      'sdStatus',
      'devKickOffDate',
      'developmentStatus',
      'testCases',
      'uatDate',
      'uatStatus',
      'productionDate',
      'mopDocument',
      'remarks',
      'actions'
    );
    return base;
  });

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
  protected readonly slippedOnlyFilter = signal<boolean>(false);
  protected readonly sortState = signal<Sort>({ active: '', direction: '' });

  // Inline edit state
  protected readonly editingCell = signal<{ id: string; field: EditableField } | null>(null);
  protected editingValue: string | number | null = '';

  protected readonly projectSummaries = this.store.projectSummaries;

  protected readonly isProjectsView = computed(
    () => this.store.activeProjectTabId() === 'PROJECTS'
  );

  protected readonly activeBucket = computed<ProjectBucket | null>(() => {
    const id = this.store.activeProjectTabId();
    if (id === 'ALL' || id === 'PROJECTS') return null;
    return this.store.getProjectBucketById(id) ?? null;
  });

  protected readonly tabCrs = computed<ChangeRequestRecord[]>(() => {
    const tabId = this.store.activeProjectTabId();
    const all = this.store.crs();
    if (tabId === 'ALL' || tabId === 'PROJECTS') return all;
    return all.filter((c) => c.projectId === tabId);
  });

  protected readonly tabStats = computed(() =>
    computeCrStats(this.tabCrs(), this.store.projectBuckets().length)
  );

  protected readonly hasActiveFilters = computed(
    () =>
      this.searchQuery().trim().length > 0 ||
      this.crStatusFilter() !== 'ALL' ||
      this.sdStatusFilter() !== 'ALL' ||
      this.uatStatusFilter() !== 'ALL' ||
      this.devStatusFilter() !== 'ALL' ||
      this.slippedOnlyFilter()
  );

  protected readonly filteredCrs = computed<ChangeRequestRecord[]>(() => {
    const query = this.searchQuery().trim().toLowerCase();
    const statusFilter = this.crStatusFilter();
    const sdFilter = this.sdStatusFilter();
    const uatFilter = this.uatStatusFilter();
    const devFilter = this.devStatusFilter();
    const slippedOnly = this.slippedOnlyFilter();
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
      if (slippedOnly && !isTimelineSlipped(cr)) return false;

      if (query) {
        const allDocNames = [
          ...cr.brdDocument,
          ...cr.manDaysBreakdown,
          ...cr.purchaseOrder,
          ...cr.sdDocument,
          ...cr.testCases,
          ...cr.mopDocument,
          ...cr.remarksDocument,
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
        case 'uatDate':
          return (a.uatDate ?? '').localeCompare(b.uatDate ?? '') * dir;
        case 'uatStatus':
          return a.uatStatus.localeCompare(b.uatStatus) * dir;
        case 'productionDate':
          return (a.productionDate ?? '').localeCompare(b.productionDate ?? '') * dir;
        default:
          return 0;
      }
    });
  });

  protected readonly visibleManDays = computed(() =>
    this.filteredCrs().reduce((sum, cr) => sum + (cr.manDays ?? 0), 0)
  );

  async ngOnInit(): Promise<void> {
    await this.store.initialize();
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
      this.slippedOnlyFilter.set(Boolean(preset.slippedOnly));
    }
  }

  // --- Project Tabs Management ---

  protected selectProjectTab(projectId: TrackerTabId): void {
    this.store.setActiveProjectTab(projectId);
  }

  protected openCreateProjectBucket(): void {
    if (!this.auth.canManageProjects()) return;
    const ref = this.dialog.open(ProjectBucketDialogComponent, {
      data: { mode: 'create' } satisfies ProjectBucketDialogData,
      panelClass: 'enterprise-dialog',
    });

    ref.afterClosed().subscribe(async (result?: ProjectBucketDialogResult) => {
      if (result) {
        try {
          const created = await this.store.createProjectBucket(result);
          this.notify(`Created project tab "${created.name}"`);
        } catch (err) {
          this.notifyError(err, 'Failed to create project');
        }
      }
    });
  }

  protected openEditProjectBucket(project: ProjectBucket): void {
    if (!this.auth.canManageProjects()) return;
    const ref = this.dialog.open(ProjectBucketDialogComponent, {
      data: { mode: 'edit', project } satisfies ProjectBucketDialogData,
      panelClass: 'enterprise-dialog',
    });

    ref.afterClosed().subscribe(async (result?: ProjectBucketDialogResult) => {
      if (result) {
        try {
          await this.store.updateProjectBucket(project.id, result);
          this.notify(`Updated project "${result.name}"`);
        } catch (err) {
          this.notifyError(err, 'Failed to update project');
        }
      }
    });
  }

  protected confirmDeleteProjectBucket(project: ProjectBucket): void {
    if (!this.auth.canManageProjects()) return;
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
        try {
          await this.store.deleteProjectBucket(project.id);
          this.notify(`Deleted project "${project.name}"`);
        } catch (err) {
          this.notifyError(err, 'Failed to delete project');
        }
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
    this.slippedOnlyFilter.set(false);
  }

  protected toggleQuickSlipped(): void {
    const next = !this.slippedOnlyFilter();
    this.clearFilters();
    this.slippedOnlyFilter.set(next);
  }

  protected readonly isSlipped = isTimelineSlipped;
  protected readonly slipReason = getSlipReason;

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
    if (field === 'remarks') {
      if (!this.auth.canEditUatAndRemarks()) return;
    } else {
      if (!this.auth.canEditCrAllFields()) return;
    }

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

    try {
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
    } catch (err) {
      this.notifyError(err, 'Failed to save change');
    }
  }

  // --- Inline status updates ---

  protected async updateCrStatus(cr: ChangeRequestRecord, status: CrStatus): Promise<void> {
    if (!this.auth.canEditCrAllFields() || cr.crStatus === status) return;
    try {
      await this.store.updateCr(cr.id, { crStatus: status });
      this.notify(`${cr.code} status set to ${status}`);
    } catch (err) {
      this.notifyError(err, 'Failed to update status');
    }
  }

  protected async updateSdStatus(cr: ChangeRequestRecord, status: SdStatus): Promise<void> {
    if (!this.auth.canEditCrAllFields() || cr.sdStatus === status) return;
    try {
      await this.store.updateCr(cr.id, { sdStatus: status });
      this.notify(`${cr.code} SD status set to ${status}`);
    } catch (err) {
      this.notifyError(err, 'Failed to update SD status');
    }
  }

  protected async updateDevStatus(
    cr: ChangeRequestRecord,
    status: DevelopmentStatus
  ): Promise<void> {
    if (!this.auth.canEditCrAllFields() || cr.developmentStatus === status) return;
    try {
      await this.store.updateCr(cr.id, { developmentStatus: status });
      this.notify(`${cr.code} development status set to ${status}`);
    } catch (err) {
      this.notifyError(err, 'Failed to update development status');
    }
  }

  protected async updateUatStatus(cr: ChangeRequestRecord, status: UatStatus): Promise<void> {
    if (!this.auth.canEditUatAndRemarks() || cr.uatStatus === status) return;
    try {
      await this.store.updateCr(cr.id, { uatStatus: status });
      this.notify(`${cr.code} UAT status set to ${status}`);
    } catch (err) {
      this.notifyError(err, 'Failed to update UAT status');
    }
  }

  // --- Inline Dev Kick-Off Date ---

  protected parseIsoDate(dateStr: string | null): Date | null {
    if (!dateStr) return null;
    const [y, m, d] = dateStr.split('-').map(Number);
    if (!y || !m || !d) return null;
    return new Date(y, m - 1, d);
  }

  protected async onKickOffDatePicked(cr: ChangeRequestRecord, date: Date | null): Promise<void> {
    if (!this.auth.canEditCrAllFields()) return;
    const formatted = date ? this.formatDateToIso(date) : null;
    if (formatted === cr.devKickOffDate) return;
    try {
      await this.store.updateCr(cr.id, { devKickOffDate: formatted });
      this.notify(
        formatted ? `${cr.code} dev kick-off date updated` : `${cr.code} dev kick-off date cleared`
      );
    } catch (err) {
      this.notifyError(err, 'Failed to update kick-off date');
    }
  }

  protected async onUatDatePicked(cr: ChangeRequestRecord, date: Date | null): Promise<void> {
    if (!this.auth.canEditUatAndRemarks()) return;
    const formatted = date ? this.formatDateToIso(date) : null;
    if (formatted === cr.uatDate) return;
    try {
      await this.store.updateCr(cr.id, { uatDate: formatted });
      this.notify(formatted ? `${cr.code} UAT date updated` : `${cr.code} UAT date cleared`);
    } catch (err) {
      this.notifyError(err, 'Failed to update UAT date');
    }
  }

  protected async onProductionDatePicked(
    cr: ChangeRequestRecord,
    date: Date | null
  ): Promise<void> {
    if (!this.auth.canEditCrAllFields()) return;
    const formatted = date ? this.formatDateToIso(date) : null;
    if (formatted === cr.productionDate) return;
    try {
      await this.store.updateCr(cr.id, { productionDate: formatted });
      this.notify(
        formatted
          ? `${cr.code} production date updated`
          : `${cr.code} production date cleared`
      );
    } catch (err) {
      this.notifyError(err, 'Failed to update production date');
    }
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
    if (files.length === 0 || !this.auth.canUploadCategory(category)) return;
    try {
      await this.store.uploadDocuments(cr.id, category, files);
      const label = DOCUMENT_CATEGORY_LABELS[category];
      this.notify(
        files.length === 1
          ? `${label} attached: ${files[0].name}`
          : `${files.length} files attached to ${label}`
      );
    } catch (err) {
      this.notifyError(err, 'Failed to upload document');
    }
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
      allowAddVersion: this.auth.canUploadCategory(category),
    };
    this.dialog.open(DocumentPreviewDialogComponent, {
      data,
      panelClass: 'enterprise-dialog',
      maxWidth: '95vw',
    });
  }

  protected async onDocumentDownload(doc: DocumentAttachmentMeta): Promise<void> {
    const ok = await this.store.downloadDocument(doc.id, doc.fileName);
    if (!ok) {
      this.notify('Could not download document from server');
    }
  }

  protected onDocumentRemove(
    cr: ChangeRequestRecord,
    category: DocumentCategory,
    doc: DocumentAttachmentMeta
  ): void {
    if (!this.auth.canDelete()) return;
    const label = DOCUMENT_CATEGORY_LABELS[category];
    const ref = this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: `Remove ${label} File`,
        message: `Remove "${doc.fileName}" from "${cr.code} — ${cr.name}"? This deletes the file from the server.`,
        confirmLabel: 'Remove',
        destructive: true,
      } satisfies ConfirmDialogData,
      panelClass: 'enterprise-dialog',
    });

    ref.afterClosed().subscribe(async (confirmed: boolean) => {
      if (confirmed) {
        try {
          await this.store.removeDocument(cr.id, category, doc.id);
          this.notify(`Removed ${doc.fileName}`);
        } catch (err) {
          this.notifyError(err, 'Failed to delete document');
        }
      }
    });
  }

  // --- Row actions ---

  protected openCreateCr(): void {
    if (!this.auth.canCreateCr()) return;
    const active = this.activeBucket();
    if (active) {
      this.router.navigate(['/crs/new'], { queryParams: { projectId: active.id } });
    } else {
      this.router.navigate(['/crs/new']);
    }
  }

  protected openEditCr(cr: ChangeRequestRecord): void {
    if (!this.auth.canCreateCr()) return;
    this.router.navigate(['/crs', cr.id, 'edit']);
  }

  protected openDetails(cr: ChangeRequestRecord): void {
    this.router.navigate(['/crs', cr.id]);
  }

  protected confirmDeleteCr(cr: ChangeRequestRecord): void {
    if (!this.auth.canDelete()) return;
    const ref = this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: 'Delete Change Request',
        message: `Permanently delete "${cr.code} — ${cr.name}" and all of its attached documents?`,
        confirmLabel: 'Delete CR',
        destructive: true,
      } satisfies ConfirmDialogData,
      panelClass: 'enterprise-dialog',
    });

    ref.afterClosed().subscribe(async (confirmed: boolean) => {
      if (confirmed) {
        try {
          await this.store.deleteCr(cr.id);
          this.notify(`Deleted ${cr.code}`);
        } catch (err) {
          this.notifyError(err, 'Failed to delete CR');
        }
      }
    });
  }

  // --- Utilities ---

  protected async refreshData(): Promise<void> {
    await this.store.initialize(true);
    this.notify('Refreshed from MySQL database');
  }

  protected exportCsv(): void {
    const rows = this.filteredCrs();
    const canSeeFin = this.auth.canViewFinancials();
    const headers = canSeeFin
      ? [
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
          'UAT Date',
          'UAT Status',
          'Production Date',
          'MOP Documents',
          'Remarks',
          'Remarks Attachments',
        ]
      : [
          'Project',
          'CR Code',
          'CR Name',
          'CR Status',
          'BRD Documents',
          'SD Documents',
          'SD Status',
          'Dev Kick-Off Date',
          'Development Status',
          'Test Cases',
          'UAT Date',
          'UAT Status',
          'Production Date',
          'MOP Documents',
          'Remarks',
          'Remarks Attachments',
        ];

    const escape = (val: string | number | null | undefined) => {
      const str = val === null || val === undefined ? '' : String(val);
      return `"${str.replace(/"/g, '""')}"`;
    };

    const joinNames = (docs: DocumentAttachmentMeta[]) => docs.map((d) => d.fileName).join('; ');

    const csvLines = [
      headers.join(','),
      ...rows.map((cr) => {
        const vals = canSeeFin
          ? [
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
              cr.uatDate ?? '',
              cr.uatStatus,
              cr.productionDate ?? '',
              joinNames(cr.mopDocument),
              cr.remarks,
              joinNames(cr.remarksDocument),
            ]
          : [
              this.store.getProjectName(cr.projectId),
              cr.code,
              cr.name,
              cr.crStatus,
              joinNames(cr.brdDocument),
              joinNames(cr.sdDocument),
              cr.sdStatus,
              cr.devKickOffDate ?? '',
              cr.developmentStatus,
              joinNames(cr.testCases),
              cr.uatDate ?? '',
              cr.uatStatus,
              cr.productionDate ?? '',
              joinNames(cr.mopDocument),
              cr.remarks,
              joinNames(cr.remarksDocument),
            ];
        return vals.map(escape).join(',');
      }),
    ];

    const scopeName = this.activeBucket()?.code ?? 'ALL_CRS';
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

  private notify(message: string): void {
    this.snackBar.open(message, undefined, {
      duration: 2400,
      horizontalPosition: 'right',
      verticalPosition: 'bottom',
      panelClass: 'app-snackbar-success',
    });
  }

  private notifyError(err: unknown, fallback: string): void {
    const msg = err instanceof HttpErrorResponse ? err.error?.message : null;
    this.notify(msg || fallback);
  }
}
