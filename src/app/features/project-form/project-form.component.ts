import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  ACCEPTED_DOCUMENT_TYPES,
  ALL_DOCUMENT_CATEGORIES,
  DEVELOPMENT_STATUS_OPTIONS,
  DOCUMENT_CATEGORY_LABELS,
  DevelopmentStatus,
  DocumentAttachmentMeta,
  DocumentCategory,
  PROJECT_STATUS_OPTIONS,
  ProjectFormValue,
  ProjectRecord,
  ProjectStatus,
  SD_STATUS_OPTIONS,
  SdStatus,
  UAT_STATUS_OPTIONS,
  UatStatus,
  formatFileSize,
} from '../../core/models/project.model';
import { ProjectStoreService } from '../../core/services/project-store.service';
import {
  DocumentPreviewDialogComponent,
  DocumentPreviewDialogData,
} from '../../shared/components/document-preview-dialog/document-preview-dialog.component';

interface DocumentSlotState {
  existing: DocumentAttachmentMeta[];
  stagedFiles: File[];
  removedIds: string[];
}

export interface DisplaySlotFile {
  key: string;
  fileName: string;
  size: number;
  isStaged: boolean;
  stagedIndex?: number;
  existingMeta?: DocumentAttachmentMeta;
}

@Component({
  selector: 'app-project-form',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatDatepickerModule,
    MatDialogModule,
    MatSnackBarModule,
    MatTooltipModule,
  ],
  templateUrl: './project-form.component.html',
  styleUrl: './project-form.component.scss',
})
export class ProjectFormComponent implements OnInit {
  private readonly fb = inject(FormBuilder);
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly store = inject(ProjectStoreService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);

  protected readonly projectStatusOptions = PROJECT_STATUS_OPTIONS;
  protected readonly sdStatusOptions = SD_STATUS_OPTIONS;
  protected readonly devStatusOptions = DEVELOPMENT_STATUS_OPTIONS;
  protected readonly uatStatusOptions = UAT_STATUS_OPTIONS;
  protected readonly acceptedTypes = ACCEPTED_DOCUMENT_TYPES;
  protected readonly categories = ALL_DOCUMENT_CATEGORIES;
  protected readonly categoryLabels = DOCUMENT_CATEGORY_LABELS;
  protected readonly formatSize = formatFileSize;

  protected readonly isEditMode = signal<boolean>(false);
  protected readonly saving = signal<boolean>(false);
  protected readonly notFound = signal<boolean>(false);
  protected editingProject: ProjectRecord | null = null;

  protected readonly docSlots = signal<Record<DocumentCategory, DocumentSlotState>>({
    brdDocument: { existing: [], stagedFiles: [], removedIds: [] },
    manDaysBreakdown: { existing: [], stagedFiles: [], removedIds: [] },
    purchaseOrder: { existing: [], stagedFiles: [], removedIds: [] },
    sdDocument: { existing: [], stagedFiles: [], removedIds: [] },
    testCases: { existing: [], stagedFiles: [], removedIds: [] },
  });

  protected readonly form = this.fb.group({
    code: ['', [Validators.required, Validators.maxLength(30)]],
    name: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(160)]],
    projectStatus: ['Not Started' as ProjectStatus, Validators.required],
    manDays: [null as number | null, [Validators.min(0), Validators.max(10000)]],
    sdStatus: ['Not Started' as SdStatus, Validators.required],
    devKickOffDate: [null as Date | null],
    developmentStatus: ['Not Started' as DevelopmentStatus, Validators.required],
    uatStatus: ['Not Started' as UatStatus, Validators.required],
    remarks: ['', [Validators.maxLength(2000)]],
  });

  async ngOnInit(): Promise<void> {
    await this.store.initialize();
    const id = this.route.snapshot.paramMap.get('id');

    if (id) {
      const record = this.store.getProjectById(id);
      if (!record) {
        this.notFound.set(true);
        return;
      }
      this.isEditMode.set(true);
      this.editingProject = record;

      this.form.patchValue({
        code: record.code,
        name: record.name,
        projectStatus: record.projectStatus,
        manDays: record.manDays,
        sdStatus: record.sdStatus,
        devKickOffDate: this.parseIsoDate(record.devKickOffDate),
        developmentStatus: record.developmentStatus,
        uatStatus: record.uatStatus,
        remarks: record.remarks,
      });

      this.docSlots.set({
        brdDocument: { existing: [...record.brdDocument], stagedFiles: [], removedIds: [] },
        manDaysBreakdown: {
          existing: [...record.manDaysBreakdown],
          stagedFiles: [],
          removedIds: [],
        },
        purchaseOrder: { existing: [...record.purchaseOrder], stagedFiles: [], removedIds: [] },
        sdDocument: { existing: [...record.sdDocument], stagedFiles: [], removedIds: [] },
        testCases: { existing: [...record.testCases], stagedFiles: [], removedIds: [] },
      });
    } else {
      this.form.patchValue({ code: this.store.generateNextCode() });
    }
  }

  protected onFilesSelected(category: DocumentCategory, event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = input.files ? Array.from(input.files) : [];
    input.value = '';
    if (files.length === 0) return;

    this.appendStagedFiles(category, files);
  }

  protected onFilesDropped(category: DocumentCategory, event: DragEvent): void {
    event.preventDefault();
    const files = event.dataTransfer?.files ? Array.from(event.dataTransfer.files) : [];
    if (files.length === 0) return;

    this.appendStagedFiles(category, files);
  }

  protected onDragOver(event: DragEvent): void {
    event.preventDefault();
  }

  private appendStagedFiles(category: DocumentCategory, files: File[]): void {
    this.docSlots.update((slots) => ({
      ...slots,
      [category]: {
        ...slots[category],
        stagedFiles: [...files, ...slots[category].stagedFiles],
      },
    }));
  }

  protected getSlotFiles(category: DocumentCategory): DisplaySlotFile[] {
    const slot = this.docSlots()[category];
    const removedSet = new Set(slot.removedIds);

    const staged: DisplaySlotFile[] = slot.stagedFiles.map((file, idx) => ({
      key: `staged-${idx}-${file.name}`,
      fileName: file.name,
      size: file.size,
      isStaged: true,
      stagedIndex: idx,
    }));

    const existing: DisplaySlotFile[] = slot.existing
      .filter((doc) => !removedSet.has(doc.id))
      .map((doc) => ({
        key: doc.id,
        fileName: doc.fileName,
        size: doc.size,
        isStaged: false,
        existingMeta: doc,
      }));

    return [...staged, ...existing];
  }

  protected removeFileFromSlot(category: DocumentCategory, item: DisplaySlotFile): void {
    this.docSlots.update((slots) => {
      const current = slots[category];
      if (item.isStaged && item.stagedIndex !== undefined) {
        return {
          ...slots,
          [category]: {
            ...current,
            stagedFiles: current.stagedFiles.filter((_, idx) => idx !== item.stagedIndex),
          },
        };
      }
      if (item.existingMeta) {
        return {
          ...slots,
          [category]: {
            ...current,
            removedIds: [...current.removedIds, item.existingMeta.id],
          },
        };
      }
      return slots;
    });
  }

  protected previewSlotFile(category: DocumentCategory, item: DisplaySlotFile): void {
    const projectLabel = this.form.value.name?.trim() || 'New Project';

    if (item.isStaged && item.stagedIndex !== undefined) {
      const file = this.docSlots()[category].stagedFiles[item.stagedIndex];
      if (!file) return;
      const tempMeta: DocumentAttachmentMeta = {
        id: 'staged',
        category,
        fileName: file.name,
        mimeType: file.type,
        size: file.size,
        uploadedAt: new Date().toISOString(),
      };
      this.dialog.open(DocumentPreviewDialogComponent, {
        data: {
          meta: tempMeta,
          projectName: projectLabel,
          directFile: file,
        } satisfies DocumentPreviewDialogData,
        panelClass: 'enterprise-dialog',
        maxWidth: '95vw',
      });
    } else if (item.existingMeta) {
      const slot = this.docSlots()[category];
      const removedSet = new Set(slot.removedIds);
      const activeExisting = slot.existing.filter((d) => !removedSet.has(d.id));
      this.dialog.open(DocumentPreviewDialogComponent, {
        data: {
          meta: item.existingMeta,
          allVersions: activeExisting,
          projectName: projectLabel,
          projectId: this.editingProject?.id,
          allowAddVersion: false,
        } satisfies DocumentPreviewDialogData,
        panelClass: 'enterprise-dialog',
        maxWidth: '95vw',
      });
    }
  }

  protected async downloadSlotFile(category: DocumentCategory, item: DisplaySlotFile): Promise<void> {
    if (item.isStaged && item.stagedIndex !== undefined) {
      const file = this.docSlots()[category].stagedFiles[item.stagedIndex];
      if (!file) return;
      const url = URL.createObjectURL(file);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } else if (item.existingMeta) {
      await this.store.downloadDocument(item.existingMeta.id);
    }
  }

  protected clearKickOffDate(): void {
    this.form.patchValue({ devKickOffDate: null });
  }

  protected async onSubmit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.saving.set(true);
    try {
      const raw = this.form.getRawValue();
      const formValue: ProjectFormValue = {
        code: (raw.code ?? '').trim(),
        name: (raw.name ?? '').trim(),
        projectStatus: raw.projectStatus ?? 'Not Started',
        manDays:
          raw.manDays !== null && raw.manDays !== undefined && String(raw.manDays) !== ''
            ? Number(raw.manDays)
            : null,
        sdStatus: raw.sdStatus ?? 'Not Started',
        devKickOffDate: raw.devKickOffDate ? this.formatDateToIso(raw.devKickOffDate) : null,
        developmentStatus: raw.developmentStatus ?? 'Not Started',
        uatStatus: raw.uatStatus ?? 'Not Started',
        remarks: raw.remarks ?? '',
      };

      const slots = this.docSlots();
      const stagedAdds: Partial<Record<DocumentCategory, File[]>> = {};
      const stagedRemovals: Partial<Record<DocumentCategory, string[]>> = {};

      for (const cat of this.categories) {
        if (slots[cat].stagedFiles.length > 0) {
          // Reverse so newest selected file ends up at index 0
          stagedAdds[cat] = [...slots[cat].stagedFiles].reverse();
        }
        if (slots[cat].removedIds.length > 0) {
          stagedRemovals[cat] = slots[cat].removedIds;
        }
      }

      if (this.isEditMode() && this.editingProject) {
        await this.store.updateProject(
          this.editingProject.id,
          formValue,
          stagedAdds,
          stagedRemovals
        );
        this.snackBar.open(`Updated ${formValue.code}`, undefined, {
          duration: 2400,
          horizontalPosition: 'right',
          verticalPosition: 'bottom',
          panelClass: 'app-snackbar-success',
        });
      } else {
        const created = await this.store.createProject(formValue, stagedAdds);
        this.snackBar.open(`Created ${created.code} — ${created.name}`, undefined, {
          duration: 2600,
          horizontalPosition: 'right',
          verticalPosition: 'bottom',
          panelClass: 'app-snackbar-success',
        });
      }

      this.router.navigate(['/tracker']);
    } finally {
      this.saving.set(false);
    }
  }

  private parseIsoDate(dateStr: string | null): Date | null {
    if (!dateStr) return null;
    const [y, m, d] = dateStr.split('-').map(Number);
    if (!y || !m || !d) return null;
    return new Date(y, m - 1, d);
  }

  private formatDateToIso(date: Date): string {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, '0');
    const d = String(date.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }
}
