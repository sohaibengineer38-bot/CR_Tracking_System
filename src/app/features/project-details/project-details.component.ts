import { Component, OnInit, computed, inject } from '@angular/core';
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
  ChangeRequestRecord,
  DOCUMENT_CATEGORY_LABELS,
  DocumentAttachmentMeta,
  DocumentCategory,
  formatFileSize,
} from '../../core/models/project.model';
import { ProjectStoreService } from '../../core/services/project-store.service';
import { AuthService } from '../../core/services/auth.service';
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
export class ProjectDetailsComponent implements OnInit {
  private readonly route = inject(ActivatedRoute);
  private readonly router = inject(Router);
  protected readonly store = inject(ProjectStoreService);
  protected readonly auth = inject(AuthService);
  private readonly dialog = inject(MatDialog);
  private readonly snackBar = inject(MatSnackBar);

  protected readonly visibleCategories = computed<readonly DocumentCategory[]>(() =>
    this.auth.canViewFinancials()
      ? ALL_DOCUMENT_CATEGORIES
      : ALL_DOCUMENT_CATEGORIES.filter(
          (c) => c !== 'manDaysBreakdown' && c !== 'purchaseOrder'
        )
  );
  protected readonly categoryLabels = DOCUMENT_CATEGORY_LABELS;
  protected readonly acceptedTypes = ACCEPTED_DOCUMENT_TYPES;
  protected readonly formatSize = formatFileSize;

  ngOnInit(): void {
    this.store.initialize();
  }

  private readonly crId = toSignal(
    this.route.paramMap.pipe(map((params) => params.get('id') ?? '')),
    { initialValue: '' }
  );

  protected readonly cr = computed<ChangeRequestRecord | undefined>(() =>
    this.store.crs().find((c) => c.id === this.crId())
  );

  protected readonly projectName = computed<string>(() => {
    const item = this.cr();
    return item ? this.store.getProjectName(item.projectId) : '';
  });

  protected readonly milestones = computed<MilestoneStep[]>(() => {
    const c = this.cr();
    if (!c) return [];

    const brdDone = c.brdDocument.length > 0;
    const poDone = c.purchaseOrder.length > 0;
    const sdDone = c.sdStatus === 'Signed Off' || c.sdStatus === 'N/A';
    const devStarted = Boolean(c.devKickOffDate) || c.developmentStatus !== 'Not Started';
    const devDone = c.developmentStatus === 'Completed';
    const uatDone = c.uatStatus === 'Signed Off' || c.uatStatus === 'Passed';

    const steps: MilestoneStep[] = [
      {
        label: 'BRD',
        done: brdDone,
        active: !brdDone,
        detail: brdDone ? `${c.brdDocument.length} file(s)` : 'Pending BRD',
      },
    ];

    if (this.auth.canViewFinancials()) {
      steps.push({
        label: 'Purchase Order',
        done: poDone,
        active: brdDone && !poDone,
        detail: poDone ? `${c.purchaseOrder.length} file(s)` : 'Awaiting PO',
      });
    }

    steps.push(
      {
        label: 'SD Sign-Off',
        done: sdDone,
        active: (this.auth.canViewFinancials() ? poDone : brdDone) && !sdDone,
        detail: c.sdStatus,
      },
      {
        label: 'Dev Kick-Off',
        done: devStarted,
        active: sdDone && !devStarted,
        detail: c.devKickOffDate ?? 'Not Scheduled',
      },
      {
        label: 'Development',
        done: devDone,
        active: devStarted && !devDone,
        detail: c.developmentStatus,
      },
      {
        label: 'UAT Sign-Off',
        done: uatDone,
        active: devDone && !uatDone,
        detail: c.uatStatus,
      }
    );

    return steps;
  });

  protected openParentProjectTab(projectId: string): void {
    this.store.setActiveProjectTab(projectId);
    this.router.navigate(['/tracker']);
  }

  protected getDocs(cr: ChangeRequestRecord, category: DocumentCategory): DocumentAttachmentMeta[] {
    return cr[category];
  }

  protected previewDoc(
    cr: ChangeRequestRecord,
    category: DocumentCategory,
    doc: DocumentAttachmentMeta
  ): void {
    this.dialog.open(DocumentPreviewDialogComponent, {
      data: {
        meta: doc,
        allVersions: cr[category],
        crName: `${this.projectName()} / ${cr.code} — ${cr.name}`,
        crId: cr.id,
        allowAddVersion: this.auth.canUploadCategory(category),
      } satisfies DocumentPreviewDialogData,
      panelClass: 'enterprise-dialog',
      maxWidth: '95vw',
    });
  }

  protected async downloadDoc(doc: DocumentAttachmentMeta): Promise<void> {
    await this.store.downloadDocument(doc.id, doc.fileName);
  }

  protected async onUploadDocs(
    cr: ChangeRequestRecord,
    category: DocumentCategory,
    event: Event
  ): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = input.files ? Array.from(input.files) : [];
    input.value = '';
    if (files.length === 0) return;

    await this.store.uploadDocuments(cr.id, category, files);
    const label = DOCUMENT_CATEGORY_LABELS[category];
    this.notify(
      files.length === 1
        ? `${label} uploaded: ${files[0].name}`
        : `${files.length} files added to ${label}`
    );
  }

  protected removeDoc(
    cr: ChangeRequestRecord,
    category: DocumentCategory,
    doc: DocumentAttachmentMeta
  ): void {
    const label = DOCUMENT_CATEGORY_LABELS[category];
    const ref = this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: `Remove ${label} File`,
        message: `Remove "${doc.fileName}" from ${cr.code}?`,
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

  protected deleteCr(cr: ChangeRequestRecord): void {
    const ref = this.dialog.open(ConfirmDialogComponent, {
      data: {
        title: 'Delete Change Request',
        message: `Permanently delete "${cr.code} — ${cr.name}" and all local attachments?`,
        confirmLabel: 'Delete CR',
        destructive: true,
      } satisfies ConfirmDialogData,
      panelClass: 'enterprise-dialog',
    });

    ref.afterClosed().subscribe(async (confirmed: boolean) => {
      if (confirmed) {
        await this.store.deleteCr(cr.id);
        this.notify(`Deleted ${cr.code}`);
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
