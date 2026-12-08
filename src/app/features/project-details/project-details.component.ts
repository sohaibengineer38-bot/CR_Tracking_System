import { Component, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  ACCEPTED_DOCUMENT_TYPES,
  ALL_DOCUMENT_CATEGORIES,
  DOCUMENT_CATEGORY_LABELS,
  DocumentAttachmentMeta,
  DocumentCategory,
  ProjectRecord,
  formatFileSize,
} from '../../core/models/project.model';
import { ProjectStoreService } from '../../core/services/project-store.service';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';
import {
  DocumentPreviewDialogComponent,
  DocumentPreviewDialogData,
} from '../../shared/components/document-preview-dialog/document-preview-dialog.component';
import {
  ConfirmDialogComponent,
  ConfirmDialogData,
} from '../../shared/components/confirm-dialog/confirm-dialog.component';

interface MilestoneStep {
  label: string;
  done: boolean;
  active: boolean;
  detail: string;
}

@Component({
  selector: 'app-project-details',
  standalone: true,
  imports: [
    CommonModule,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatDialogModule,
    MatSnackBarModule,
    MatTooltipModule,
    StatusBadgeComponent,
  ],
  templateUrl: './project-details.component.html',
  styleUrl: './project-details.component.scss',
})
export class ProjectDetailsComponent {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  private readonly store = inject(ProjectStoreService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);

  protected readonly categories = ALL_DOCUMENT_CATEGORIES;
  protected readonly categoryLabels = DOCUMENT_CATEGORY_LABELS;
  protected readonly acceptedTypes = ACCEPTED_DOCUMENT_TYPES;
  protected readonly formatSize = formatFileSize;

  private readonly projectId = toSignal(
    this.route.paramMap.pipe(map((params) => params.get('id') ?? '')),
    { initialValue: '' }
  );

  protected readonly project = computed<ProjectRecord | undefined>(() =>
    this.store.projects().find((p) => p.id === this.projectId())
  );

  protected readonly milestones = computed<MilestoneStep[]>(() => {
    const p = this.project();
    if (!p) return [];

    const brdDone = p.brdDocument.length > 0;
    const poDone = p.purchaseOrder.length > 0;
    const sdDone = p.sdStatus === 'Signed Off' || p.sdStatus === 'N/A';
    const devStarted = Boolean(p.devKickOffDate) || p.developmentStatus !== 'Not Started';
    const devDone = p.developmentStatus === 'Completed';
    const uatDone = p.uatStatus === 'Signed Off' || p.uatStatus === 'Passed';

    return [
      {
        label: 'BRD',
        done: brdDone,
        active: !brdDone,
        detail: brdDone ? `${p.brdDocument.length} file(s)` : 'Pending BRD',
      },
      {
        label: 'Purchase Order',
        done: poDone,
        active: brdDone && !poDone,
        detail: poDone ? `${p.purchaseOrder.length} file(s)` : 'Awaiting PO',
      },
      {
        label: 'SD Sign-Off',
        done: sdDone,
        active: poDone && !sdDone,
        detail: p.sdStatus,
      },
      {
        label: 'Dev Kick-Off',
        done: devStarted,
        active: sdDone && !devStarted,
        detail: p.devKickOffDate ?? 'Not Scheduled',
      },
      {
        label: 'Development',
        done: devDone,
        active: devStarted && !devDone,
        detail: p.developmentStatus,
      },
      {
        label: 'UAT Sign-Off',
        done: uatDone,
        active: devDone && !uatDone,
        detail: p.uatStatus,
      },
    ];
  });

  protected getDocs(project: ProjectRecord, category: DocumentCategory): DocumentAttachmentMeta[] {
    return project[category];
  }

  protected previewDoc(
    project: ProjectRecord,
    category: DocumentCategory,
    doc: DocumentAttachmentMeta
  ): void {
    this.dialog.open(DocumentPreviewDialogComponent, {
      data: {
        meta: doc,
        allVersions: project[category],
        projectName: `${project.code} — ${project.name}`,
        projectId: project.id,
        allowAddVersion: true,
      } satisfies DocumentPreviewDialogData,
      panelClass: 'enterprise-dialog',
      maxWidth: '95vw',
    });
  }

  protected async downloadDoc(doc: DocumentAttachmentMeta): Promise<void> {
    await this.store.downloadDocument(doc.id);
  }

  protected async onUploadDocs(
    project: ProjectRecord,
    category: DocumentCategory,
    event: Event
  ): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = input.files ? Array.from(input.files) : [];
    input.value = '';
    if (files.length === 0) return;

    await this.store.uploadDocuments(project.id, category, files);
    const label = DOCUMENT_CATEGORY_LABELS[category];
    this.notify(
      files.length === 1
        ? `${label} uploaded: ${files[0].name}`
        : `${files.length} files added to ${label}`
    );
  }

  protected removeDoc(
    project: ProjectRecord,
    category: DocumentCategory,
    doc: DocumentAttachmentMeta
  ): void {
    const label = DOCUMENT_CATEGORY_LABELS[category];
    const ref = this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: `Remove ${label} File`,
        message: `Remove "${doc.fileName}" from ${project.code}?`,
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

  protected deleteProject(project: ProjectRecord): void {
    const ref = this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: 'Delete Project / CR',
        message: `Permanently delete "${project.code} — ${project.name}" and all local attachments?`,
        confirmLabel: 'Delete',
        destructive: true,
      } satisfies ConfirmDialogData,
      panelClass: 'enterprise-dialog',
    });

    ref.afterClosed().subscribe(async (confirmed: boolean) => {
      if (confirmed) {
        await this.store.deleteProject(project.id);
        this.notify(`Deleted ${project.code}`);
        this.router.navigate(['/tracker']);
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
