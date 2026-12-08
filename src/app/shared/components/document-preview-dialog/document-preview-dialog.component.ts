import { Component, OnDestroy, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatProgressSpinnerModule } from '@angular/material/progress-spinner';
import {
  ACCEPTED_DOCUMENT_TYPES,
  DOCUMENT_CATEGORY_LABELS,
  DocumentAttachmentMeta,
  DocumentCategory,
  formatFileSize,
} from '../../../core/models/project.model';
import { ProjectStoreService } from '../../../core/services/project-store.service';

export interface DocumentPreviewDialogData {
  meta: DocumentAttachmentMeta;
  allVersions?: DocumentAttachmentMeta[];
  projectName: string;
  projectId?: string;
  allowAddVersion?: boolean;
  directFile?: File;
}

type PreviewMode = 'pdf' | 'image' | 'csv' | 'text' | 'unsupported';

@Component({
  selector: 'app-document-preview-dialog',
  standalone: true,
  imports: [CommonModule, MatDialogModule, MatButtonModule, MatIconModule, MatProgressSpinnerModule],
  template: `
    <div class="preview-shell">
      <div class="preview-header">
        <div class="header-left">
          <mat-icon class="file-icon">{{ fileIcon() }}</mat-icon>
          <div class="title-block">
            <div class="file-title" [title]="activeMeta().fileName">{{ activeMeta().fileName }}</div>
            <div class="file-subtitle">
              {{ categoryLabel() }} &middot; {{ data.projectName }}
              <span class="sub-meta">
                ({{ formatSize(activeMeta().size) }} &middot;
                {{ activeMeta().uploadedAt | date: 'dd MMM yyyy, HH:mm' }})
              </span>
            </div>
          </div>
        </div>

        <div class="header-actions">
          @if (data.allowAddVersion && data.projectId) {
            <input
              #addVersionInput
              type="file"
              multiple
              hidden
              [accept]="acceptedTypes"
              (change)="onAddVersions($event)"
            />
            <button mat-stroked-button (click)="addVersionInput.click()">
              <mat-icon>upload_file</mat-icon>
              Add Version
            </button>
          }

          <button mat-flat-button color="primary" (click)="download()">
            <mat-icon>download</mat-icon>
            Download
          </button>

          <button mat-icon-button aria-label="Close preview" (click)="dialogRef.close()">
            <mat-icon>close</mat-icon>
          </button>
        </div>
      </div>

      @if (versions().length > 1) {
        <div class="version-bar">
          <span class="version-bar-label">Versions ({{ versions().length }}):</span>
          <div class="version-pills">
            @for (ver of versions(); track ver.id; let i = $index) {
              <button
                type="button"
                class="ver-btn"
                [class.active]="ver.id === activeMeta().id"
                (click)="selectVersion(ver)"
              >
                <span class="ver-name">{{ ver.fileName }}</span>
                @if (i === 0) {
                  <span class="ver-latest">Latest</span>
                }
              </button>
            }
          </div>
        </div>
      }

      <div class="preview-body">
        @if (loading()) {
          <div class="state-center">
            <mat-spinner diameter="32"></mat-spinner>
            <span>Loading document from IndexedDB...</span>
          </div>
        } @else if (errorMessage()) {
          <div class="state-center error">
            <mat-icon>error_outline</mat-icon>
            <span>{{ errorMessage() }}</span>
          </div>
        } @else {
          @switch (previewMode()) {
            @case ('pdf') {
              <iframe class="pdf-frame" [src]="safeUrl()" title="Document Preview"></iframe>
            }
            @case ('image') {
              <div class="image-stage">
                <img [src]="objectUrl()" [alt]="activeMeta().fileName" />
              </div>
            }
            @case ('csv') {
              <div class="csv-stage">
                <table class="csv-table">
                  @if (csvRows().length > 0) {
                    <thead>
                      <tr>
                        @for (cell of csvRows()[0]; track $index) {
                          <th>{{ cell }}</th>
                        }
                      </tr>
                    </thead>
                    <tbody>
                      @for (row of csvRows().slice(1); track $index) {
                        <tr>
                          @for (cell of row; track $index) {
                            <td>{{ cell }}</td>
                          }
                        </tr>
                      }
                    </tbody>
                  }
                </table>
              </div>
            }
            @case ('text') {
              <pre class="text-stage">{{ textContent() }}</pre>
            }
            @default {
              <div class="unsupported-stage">
                <div class="unsupported-icon">
                  <mat-icon>{{ fileIcon() }}</mat-icon>
                </div>
                <h3>In-browser preview is not available for this file format</h3>
                <p>
                  <strong>{{ activeMeta().fileName }}</strong> ({{ formatSize(activeMeta().size) }})
                  is safely stored in local IndexedDB persistence. Download the file to open it in
                  its native desktop application (e.g., Microsoft Word or Excel).
                </p>
                <button mat-flat-button color="primary" (click)="download()">
                  <mat-icon>download</mat-icon>
                  Download {{ activeMeta().fileName }}
                </button>
              </div>
            }
          }
        }
      </div>
    </div>
  `,
  styles: [
    `
      .preview-shell {
        display: flex;
        flex-direction: column;
        width: 880px;
        max-width: 92vw;
        height: 82vh;
        max-height: 780px;
        background: var(--surface);
      }

      .preview-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
        padding: 12px 16px;
        border-bottom: 1px solid var(--border);
        background: var(--surface-subtle);
        flex-shrink: 0;
      }

      .header-left {
        display: flex;
        align-items: center;
        gap: 12px;
        min-width: 0;
      }

      .file-icon {
        color: var(--brand);
        font-size: 24px;
        width: 24px;
        height: 24px;
        flex-shrink: 0;
      }

      .title-block {
        min-width: 0;
      }

      .file-title {
        font-size: 14px;
        font-weight: 600;
        color: var(--text-primary);
        white-space: nowrap;
        overflow: hidden;
        text-overflow: ellipsis;
      }

      .file-subtitle {
        font-size: 12px;
        color: var(--text-muted);
        line-height: 1.35;
      }

      .sub-meta {
        white-space: nowrap;
      }

      .header-actions {
        display: flex;
        align-items: center;
        gap: 8px;
        flex-shrink: 0;
      }

      .version-bar {
        display: flex;
        align-items: center;
        gap: 10px;
        min-height: 40px;
        padding: 7px 16px;
        background: #ffffff;
        border-bottom: 1px solid var(--border);
        overflow-x: auto;
        flex-shrink: 0;
        position: relative;
        z-index: 2;
      }

      .version-bar-label {
        font-size: 11.5px;
        font-weight: 600;
        color: var(--text-muted);
        white-space: nowrap;
      }

      .version-pills {
        display: flex;
        align-items: center;
        gap: 6px;
      }

      .ver-btn {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 26px;
        padding: 0 9px;
        border-radius: 4px;
        border: 1px solid var(--border);
        background: #f8fafc;
        color: var(--text-secondary);
        font: inherit;
        font-size: 12px;
        cursor: pointer;
        white-space: nowrap;

        &:hover {
          border-color: var(--border-strong);
        }

        &.active {
          border-color: var(--brand);
          background: var(--brand-soft);
          color: var(--brand);
          font-weight: 600;
        }
      }

      .ver-latest {
        font-size: 10px;
        font-weight: 700;
        background: #ecfdf5;
        color: #065f46;
        padding: 1px 5px;
        border-radius: 3px;
      }

      .preview-body {
        flex: 1;
        min-height: 0;
        overflow: auto;
        background: #eef2f6;
        display: flex;
        flex-direction: column;
      }

      .state-center {
        flex: 1;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 12px;
        color: var(--text-secondary);
      }

      .state-center.error {
        color: var(--danger);
      }

      .pdf-frame {
        width: 100%;
        height: 100%;
        border: none;
        background: #ffffff;
      }

      .image-stage {
        flex: 1;
        display: flex;
        align-items: center;
        justify-content: center;
        padding: 24px;

        img {
          max-width: 100%;
          max-height: 100%;
          border-radius: 6px;
          box-shadow: var(--shadow-md);
          background: #fff;
        }
      }

      .csv-stage {
        padding: 16px;
        overflow: auto;
        flex: 1;
      }

      .csv-table {
        width: 100%;
        border-collapse: collapse;
        background: #fff;
        font-size: 12px;
        border: 1px solid var(--border);

        th,
        td {
          padding: 8px 10px;
          border: 1px solid var(--border);
          text-align: left;
        }

        th {
          background: #f8fafc;
          font-weight: 600;
          color: var(--text-primary);
        }

        tr:nth-child(even) td {
          background: #fcfdff;
        }
      }

      .text-stage {
        margin: 16px;
        padding: 16px;
        background: #ffffff;
        border: 1px solid var(--border);
        border-radius: 6px;
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        font-size: 12px;
        line-height: 1.5;
        white-space: pre-wrap;
        word-break: break-word;
      }

      .unsupported-stage {
        flex: 1;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        text-align: center;
        padding: 32px;
        max-width: 480px;
        margin: 0 auto;

        .unsupported-icon {
          width: 56px;
          height: 56px;
          border-radius: 12px;
          background: #e2e8f0;
          color: #334155;
          display: flex;
          align-items: center;
          justify-content: center;
          margin-bottom: 16px;

          mat-icon {
            font-size: 28px;
            width: 28px;
            height: 28px;
          }
        }

        h3 {
          margin: 0 0 8px;
          font-size: 15px;
          font-weight: 600;
          color: var(--text-primary);
        }

        p {
          margin: 0 0 20px;
          font-size: 13px;
          color: var(--text-secondary);
          line-height: 1.5;
        }
      }
    `,
  ],
})
export class DocumentPreviewDialogComponent implements OnInit, OnDestroy {
  protected readonly dialogRef = inject(MatDialogRef<DocumentPreviewDialogComponent>);
  protected readonly data = inject<DocumentPreviewDialogData>(MAT_DIALOG_DATA);
  private readonly store = inject(ProjectStoreService);
  private readonly sanitizer = inject(DomSanitizer);

  protected readonly acceptedTypes = ACCEPTED_DOCUMENT_TYPES;
  protected readonly activeMeta = signal<DocumentAttachmentMeta>(this.data.meta);
  protected readonly versions = signal<DocumentAttachmentMeta[]>(
    this.data.allVersions && this.data.allVersions.length > 0
      ? this.data.allVersions
      : [this.data.meta]
  );
  protected readonly loading = signal<boolean>(true);
  protected readonly errorMessage = signal<string | null>(null);
  protected readonly previewMode = signal<PreviewMode>('unsupported');
  protected readonly safeUrl = signal<SafeResourceUrl | null>(null);
  protected readonly objectUrl = signal<string | null>(null);
  protected readonly textContent = signal<string>('');
  protected readonly csvRows = signal<string[][]>([]);

  private activeBlob: Blob | null = null;
  private rawObjectUrl: string | null = null;

  protected readonly formatSize = formatFileSize;

  protected categoryLabel(): string {
    return DOCUMENT_CATEGORY_LABELS[this.activeMeta().category as DocumentCategory] ?? 'Document';
  }

  protected fileIcon(): string {
    const name = this.activeMeta().fileName.toLowerCase();
    if (name.endsWith('.pdf')) return 'picture_as_pdf';
    if (name.endsWith('.xls') || name.endsWith('.xlsx') || name.endsWith('.csv'))
      return 'table_chart';
    if (name.endsWith('.doc') || name.endsWith('.docx')) return 'description';
    if (/\.(png|jpg|jpeg|webp|gif)$/.test(name)) return 'image';
    return 'insert_drive_file';
  }

  async ngOnInit(): Promise<void> {
    if (this.data.directFile) {
      await this.renderBlob(this.data.directFile, this.activeMeta());
    } else {
      await this.loadFromIndexedDb(this.activeMeta().id);
    }
  }

  ngOnDestroy(): void {
    this.revokeObjectUrl();
  }

  protected async selectVersion(ver: DocumentAttachmentMeta): Promise<void> {
    if (ver.id === this.activeMeta().id) return;
    this.activeMeta.set(ver);
    await this.loadFromIndexedDb(ver.id);
  }

  private async loadFromIndexedDb(docId: string): Promise<void> {
    this.loading.set(true);
    this.errorMessage.set(null);
    try {
      const record = await this.store.getDocumentRecord(docId);
      if (!record) {
        this.errorMessage.set('Document binary could not be found in local IndexedDB.');
        return;
      }
      await this.renderBlob(record.blob, record);
    } catch {
      this.errorMessage.set('Failed to read document from local storage.');
    } finally {
      this.loading.set(false);
    }
  }

  private async renderBlob(blob: Blob, meta: DocumentAttachmentMeta): Promise<void> {
    this.revokeObjectUrl();
    this.activeBlob = blob;
    this.loading.set(true);

    const lower = meta.fileName.toLowerCase();
    const mime = (meta.mimeType || blob.type || '').toLowerCase();

    if (mime.includes('pdf') || lower.endsWith('.pdf')) {
      const pdfBlob =
        blob.type === 'application/pdf' ? blob : new Blob([blob], { type: 'application/pdf' });
      this.rawObjectUrl = URL.createObjectURL(pdfBlob);
      this.safeUrl.set(this.sanitizer.bypassSecurityTrustResourceUrl(this.rawObjectUrl));
      this.previewMode.set('pdf');
    } else if (mime.startsWith('image/') || /\.(png|jpg|jpeg|webp|gif)$/.test(lower)) {
      this.rawObjectUrl = URL.createObjectURL(blob);
      this.objectUrl.set(this.rawObjectUrl);
      this.previewMode.set('image');
    } else if (mime.includes('csv') || lower.endsWith('.csv')) {
      const text = await blob.text();
      this.csvRows.set(this.parseCsv(text));
      this.previewMode.set('csv');
    } else if (mime.startsWith('text/') || /\.(txt|json|xml|md|log)$/.test(lower)) {
      this.textContent.set(await blob.text());
      this.previewMode.set('text');
    } else {
      this.previewMode.set('unsupported');
    }

    this.loading.set(false);
  }

  private parseCsv(text: string): string[][] {
    return text
      .split(/\r?\n/)
      .filter((line) => line.trim().length > 0)
      .map((line) => line.split(',').map((c) => c.trim().replace(/^"|"$/g, '')));
  }

  async onAddVersions(event: Event): Promise<void> {
    const input = event.target as HTMLInputElement;
    const files = input.files ? Array.from(input.files) : [];
    input.value = '';
    if (files.length === 0 || !this.data.projectId) return;

    const updatedList = await this.store.uploadDocuments(
      this.data.projectId,
      this.activeMeta().category,
      files
    );
    if (updatedList.length > 0) {
      this.versions.set(updatedList);
      this.activeMeta.set(updatedList[0]);
      await this.loadFromIndexedDb(updatedList[0].id);
    }
  }

  download(): void {
    if (!this.activeBlob) return;
    const url = URL.createObjectURL(this.activeBlob);
    const a = document.createElement('a');
    a.href = url;
    a.download = this.activeMeta().fileName;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  private revokeObjectUrl(): void {
    if (this.rawObjectUrl) {
      URL.revokeObjectURL(this.rawObjectUrl);
      this.rawObjectUrl = null;
    }
  }
}
