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
  DEVELOPMENT_STATUS_OPTIONS,
  DOCUMENT_CATEGORY_LABELS,
  DevelopmentStatus,
  DocumentAttachmentMeta,
  DocumentCategory,
  PROJECT_STATUS_OPTIONS,
  ProjectRecord,
  ProjectStatus,
  SD_STATUS_OPTIONS,
  SdStatus,
  UAT_STATUS_OPTIONS,
  UatStatus,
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
    'projectStatus',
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

  protected readonly projectStatusOptions = PROJECT_STATUS_OPTIONS;
  protected readonly sdStatusOptions = SD_STATUS_OPTIONS;
  protected readonly devStatusOptions = DEVELOPMENT_STATUS_OPTIONS;
  protected readonly uatStatusOptions = UAT_STATUS_OPTIONS;

  // Filter & sort signals
  protected readonly searchQuery = signal<string>('');
  protected readonly projectStatusFilter = signal<ProjectStatus | 'ALL'>('ALL');
  protected readonly sdStatusFilter = signal<SdStatus | 'ALL' | 'PENDING_SIGNOFF'>('ALL');
  protected readonly uatStatusFilter = signal<UatStatus | 'ALL' | 'PENDING_UAT'>('ALL');
  protected readonly devStatusFilter = signal<DevelopmentStatus | 'ALL'>('ALL');
  protected readonly sortState = signal<Sort>({ active: '', direction: '' });

  // Inline edit state
  protected readonly editingCell = signal<{ id: string; field: EditableField } | null>(null);
  protected editingValue: string | number | null = '';

  protected readonly hasActiveFilters = computed(
    () =>
      this.searchQuery().trim().length > 0 ||
      this.projectStatusFilter() !== 'ALL' ||
      this.sdStatusFilter() !== 'ALL' ||
      this.uatStatusFilter() !== 'ALL' ||
      this.devStatusFilter() !== 'ALL'
  );

  protected readonly filteredProjects = computed<ProjectRecord[]>(() => {
    const query = this.searchQuery().trim().toLowerCase();
    const pStatus = this.projectStatusFilter();
    const sdFilter = this.sdStatusFilter();
    const uatFilter = this.uatStatusFilter();
    const devFilter = this.devStatusFilter();
    const sort = this.sortState();

    const filtered = this.store.projects().filter((p) => {
      if (pStatus !== 'ALL' && p.projectStatus !== pStatus) return false;

      if (sdFilter === 'PENDING_SIGNOFF') {
        if (!isPendingSdSignOff(p)) return false;
      } else if (sdFilter !== 'ALL' && p.sdStatus !== sdFilter) {
        return false;
      }

      if (uatFilter === 'PENDING_UAT') {
        if (!isPendingUat(p)) return false;
      } else if (uatFilter !== 'ALL' && p.uatStatus !== uatFilter) {
        return false;
      }

      if (devFilter !== 'ALL' && p.developmentStatus !== devFilter) return false;

      if (query) {
        const allDocNames = [
          ...p.brdDocument,
          ...p.manDaysBreakdown,
          ...p.purchaseOrder,
          ...p.sdDocument,
          ...p.testCases,
        ].map((d) => d.fileName);

        const haystack = [
          p.code,
          p.name,
          p.remarks,
          p.projectStatus,
          p.sdStatus,
          p.developmentStatus,
          p.uatStatus,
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
        case 'projectStatus':
          return a.projectStatus.localeCompare(b.projectStatus) * dir;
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
    this.filteredProjects().reduce((sum, p) => sum + (p.manDays ?? 0), 0)
  );

  ngOnInit(): void {
    const preset = this.store.consumePendingFilterPreset();
    if (preset) {
      this.searchQuery.set(preset.search ?? '');
      this.projectStatusFilter.set(preset.projectStatus ?? 'ALL');
      this.sdStatusFilter.set(preset.sdStatus ?? 'ALL');
      this.uatStatusFilter.set(preset.uatStatus ?? 'ALL');
      this.devStatusFilter.set(preset.developmentStatus ?? 'ALL');
    }
  }

  protected onSortChange(sort: Sort): void {
    this.sortState.set(sort);
  }

  protected clearFilters(): void {
    this.searchQuery.set('');
    this.projectStatusFilter.set('ALL');
    this.sdStatusFilter.set('ALL');
    this.uatStatusFilter.set('ALL');
    this.devStatusFilter.set('ALL');
  }

  protected toggleQuickProjectStatus(status: ProjectStatus): void {
    const next = this.projectStatusFilter() === status ? 'ALL' : status;
    this.clearFilters();
    this.projectStatusFilter.set(next);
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

  protected startEdit(project: ProjectRecord, field: EditableField): void {
    this.editingCell.set({ id: project.id, field });
    if (field === 'name') {
      this.editingValue = project.name;
    } else if (field === 'manDays') {
      this.editingValue = project.manDays !== null ? String(project.manDays) : '';
    } else {
      this.editingValue = project.remarks;
    }
  }

  protected cancelEdit(): void {
    this.editingCell.set(null);
    this.editingValue = '';
  }

  protected async saveInlineEdit(project: ProjectRecord, field: EditableField): Promise<void> {
    if (!this.isEditing(project.id, field)) return;

    const raw = this.editingValue;
    const rawStr = raw === null || raw === undefined ? '' : String(raw);
    this.editingCell.set(null);

    if (field === 'name') {
      const trimmed = rawStr.trim();
      if (!trimmed || trimmed === project.name) return;
      await this.store.updateProject(project.id, { name: trimmed });
      this.notify('Project name updated');
    } else if (field === 'manDays') {
      const trimmed = rawStr.trim();
      const parsed = trimmed === '' ? null : Number(trimmed);
      if (parsed !== null && (Number.isNaN(parsed) || parsed < 0)) {
        this.notify('Man-days must be a valid non-negative number');
        return;
      }
      if (parsed === project.manDays) return;
      await this.store.updateProject(project.id, { manDays: parsed });
      this.notify('Man-days updated');
    } else if (field === 'remarks') {
      const trimmed = rawStr.trim();
      if (trimmed === project.remarks) return;
      await this.store.updateProject(project.id, { remarks: trimmed });
      this.notify('Remarks saved');
    }
  }

  // --- Inline status updates ---

  protected async updateProjectStatus(project: ProjectRecord, status: ProjectStatus): Promise<void> {
    if (project.projectStatus === status) return;
    await this.store.updateProject(project.id, { projectStatus: status });
    this.notify(`${project.code} status set to ${status}`);
  }

  protected async updateSdStatus(project: ProjectRecord, status: SdStatus): Promise<void> {
    if (project.sdStatus === status) return;
    await this.store.updateProject(project.id, { sdStatus: status });
    this.notify(`${project.code} SD status set to ${status}`);
  }

  protected async updateDevStatus(project: ProjectRecord, status: DevelopmentStatus): Promise<void> {
    if (project.developmentStatus === status) return;
    await this.store.updateProject(project.id, { developmentStatus: status });
    this.notify(`${project.code} development status set to ${status}`);
  }

  protected async updateUatStatus(project: ProjectRecord, status: UatStatus): Promise<void> {
    if (project.uatStatus === status) return;
    await this.store.updateProject(project.id, { uatStatus: status });
    this.notify(`${project.code} UAT status set to ${status}`);
  }

  // --- Inline Dev Kick-Off Date ---

  protected parseIsoDate(dateStr: string | null): Date | null {
    if (!dateStr) return null;
    const [y, m, d] = dateStr.split('-').map(Number);
    if (!y || !m || !d) return null;
    return new Date(y, m - 1, d);
  }

  protected async onKickOffDatePicked(project: ProjectRecord, date: Date | null): Promise<void> {
    const formatted = date ? this.formatDateToIso(date) : null;
    if (formatted === project.devKickOffDate) return;
    await this.store.updateProject(project.id, { devKickOffDate: formatted });
    this.notify(
      formatted
        ? `${project.code} dev kick-off date updated`
        : `${project.code} dev kick-off date cleared`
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
    project: ProjectRecord,
    category: DocumentCategory,
    files: File[]
  ): Promise<void> {
    if (files.length === 0) return;
    await this.store.uploadDocuments(project.id, category, files);
    const label = DOCUMENT_CATEGORY_LABELS[category];
    this.notify(
      files.length === 1
        ? `${label} attached: ${files[0].name}`
        : `${files.length} files attached to ${label}`
    );
  }

  protected onDocumentPreview(
    project: ProjectRecord,
    category: DocumentCategory,
    doc: DocumentAttachmentMeta
  ): void {
    const data: DocumentPreviewDialogData = {
      meta: doc,
      allVersions: project[category],
      projectName: `${project.code} — ${project.name}`,
      projectId: project.id,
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
    project: ProjectRecord,
    category: DocumentCategory,
    doc: DocumentAttachmentMeta
  ): void {
    const label = DOCUMENT_CATEGORY_LABELS[category];
    const ref = this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: `Remove ${label} File`,
        message: `Remove "${doc.fileName}" from "${project.name}"? This deletes the file from local browser storage.`,
        confirmLabel: 'Remove',
        destructive: true,
      } satisfies ConfirmDialogData,
      panelClass: 'enterprise-dialog',
    });

    ref.afterClosed().subscribe(async (confirmed: boolean) => {
      if (confirmed) {
        await this.store.removeDocument(project.id, category, doc.id);
        this.notify(`Removed ${doc.fileName}`);
      }
    });
  }

  // --- Row actions ---

  protected openCreateProject(): void {
    this.router.navigate(['/projects/new']);
  }

  protected openEditProject(project: ProjectRecord): void {
    this.router.navigate(['/projects', project.id, 'edit']);
  }

  protected openDetails(project: ProjectRecord): void {
    this.router.navigate(['/projects', project.id]);
  }

  protected confirmDeleteProject(project: ProjectRecord): void {
    const ref = this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: 'Delete Project / CR',
        message: `Permanently delete "${project.code} — ${project.name}" and all of its attached documents from local storage?`,
        confirmLabel: 'Delete Project',
        destructive: true,
      } satisfies ConfirmDialogData,
      panelClass: 'enterprise-dialog',
    });

    ref.afterClosed().subscribe(async (confirmed: boolean) => {
      if (confirmed) {
        await this.store.deleteProject(project.id);
        this.notify(`Deleted ${project.code}`);
      }
    });
  }

  // --- Utilities ---

  protected exportCsv(): void {
    const rows = this.filteredProjects();
    const headers = [
      'Code',
      'Project Name',
      'Project Status',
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
      ...rows.map((p) =>
        [
          p.code,
          p.name,
          p.projectStatus,
          joinNames(p.brdDocument),
          p.manDays ?? '',
          joinNames(p.manDaysBreakdown),
          joinNames(p.purchaseOrder),
          joinNames(p.sdDocument),
          p.sdStatus,
          p.devKickOffDate ?? '',
          p.developmentStatus,
          joinNames(p.testCases),
          p.uatStatus,
          p.remarks,
        ]
          .map(escape)
          .join(',')
      ),
    ];

    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `CR_Project_Tracker_${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    this.notify(`Exported ${rows.length} records to CSV`);
  }

  protected confirmResetSampleData(): void {
    const ref = this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: 'Reset Sample Data',
        message:
          'Restore the 12 sample IT projects (including BRDs, Effort Breakdowns, and multi-version sample documents)? Any custom projects or edits saved in IndexedDB will be replaced.',
        confirmLabel: 'Reset Data',
        destructive: true,
      } satisfies ConfirmDialogData,
      panelClass: 'enterprise-dialog',
    });

    ref.afterClosed().subscribe(async (confirmed: boolean) => {
      if (confirmed) {
        this.clearFilters();
        await this.store.resetSampleData();
        this.notify('Sample data restored');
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
