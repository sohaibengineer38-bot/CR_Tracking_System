import { Component, computed, input, output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatTooltipModule } from '@angular/material/tooltip';
import { MatButtonModule } from '@angular/material/button';
import { MatDividerModule } from '@angular/material/divider';
import {
  ACCEPTED_DOCUMENT_TYPES,
  DocumentAttachmentMeta,
  formatFileSize,
} from '../../../core/models/project.model';

@Component({
  selector: 'app-document-cell',
  standalone: true,
  imports: [
    CommonModule,
    MatIconModule,
    MatMenuModule,
    MatTooltipModule,
    MatButtonModule,
    MatDividerModule,
  ],
  template: `
    <input
      #fileInput
      type="file"
      multiple
      hidden
      [accept]="acceptedTypes"
      (change)="onFilesPicked($event)"
    />

    @if (compactMode()) {
      @if (documents().length > 0) {
        <button
          type="button"
          class="compact-doc-btn has-files"
          [matTooltip]="compactTooltip()"
          [matMenuTriggerFor]="versionMenu"
          aria-label="Manage effort breakdown documents"
        >
          <mat-icon>attach_file</mat-icon>
          <span>{{ documents().length }}</span>
        </button>
      } @else if (canUpload()) {
        <button
          type="button"
          class="compact-doc-btn empty"
          [matTooltip]="'Attach ' + placeholderLabel()"
          (click)="fileInput.click()"
          aria-label="Attach effort breakdown document"
        >
          <mat-icon>attach_file</mat-icon>
        </button>
      }
    } @else {
      @if (latestDoc(); as doc) {
        <div class="doc-chip">
          <button
            type="button"
            class="doc-main"
            [matTooltip]="tooltipText()"
            (click)="preview.emit(doc)"
          >
            <mat-icon class="doc-icon" [class]="iconToneFor(doc.fileName)">
              {{ fileIconFor(doc.fileName) }}
            </mat-icon>
            <span class="doc-name">{{ doc.fileName }}</span>
          </button>

          @if (documents().length > 1) {
            <button
              type="button"
              class="version-pill"
              [matTooltip]="documents().length + ' versions attached — click to view all'"
              [matMenuTriggerFor]="versionMenu"
            >
              +{{ documents().length - 1 }}
            </button>
          }

          <button
            type="button"
            class="doc-menu-trigger"
            aria-label="Document versions and options"
            [matMenuTriggerFor]="versionMenu"
          >
            <mat-icon>more_vert</mat-icon>
          </button>
        </div>
      } @else if (canUpload()) {
        <button
          type="button"
          class="attach-btn"
          [matTooltip]="'Upload ' + placeholderLabel() + ' (supports multiple files)'"
          (click)="fileInput.click()"
        >
          <mat-icon>attach_file</mat-icon>
          <span>Attach</span>
        </button>
      } @else {
        <span class="readonly-dash">—</span>
      }
    }

    <mat-menu #versionMenu="matMenu" class="doc-versions-menu">
      <div class="menu-section-header" (click)="$event.stopPropagation()">
        <span>{{ placeholderLabel() }}</span>
        <span class="menu-count">{{ documents().length }} file{{ documents().length === 1 ? '' : 's' }}</span>
      </div>

      @for (item of documents(); track item.id; let idx = $index) {
        <div class="version-row" (click)="$event.stopPropagation()">
          <button
            type="button"
            class="version-info-btn"
            (click)="preview.emit(item)"
            [matTooltip]="'Preview ' + item.fileName"
          >
            <mat-icon class="doc-icon" [class]="iconToneFor(item.fileName)">
              {{ fileIconFor(item.fileName) }}
            </mat-icon>
            <div class="version-meta">
              <div class="version-name">
                {{ item.fileName }}
                @if (idx === 0 && documents().length > 1) {
                  <span class="latest-tag">Latest</span>
                }
              </div>
              <div class="version-sub">
                {{ formatSize(item.size) }} &middot; {{ item.uploadedAt | date: 'dd MMM yyyy' }}
              </div>
            </div>
          </button>

          <div class="version-actions">
            <button
              type="button"
              class="mini-icon-btn"
              matTooltip="Preview"
              (click)="preview.emit(item)"
            >
              <mat-icon>visibility</mat-icon>
            </button>
            <button
              type="button"
              class="mini-icon-btn"
              matTooltip="Download"
              (click)="download.emit(item)"
            >
              <mat-icon>download</mat-icon>
            </button>
            @if (canDelete()) {
              <button
                type="button"
                class="mini-icon-btn danger"
                matTooltip="Remove this file"
                (click)="remove.emit(item)"
              >
                <mat-icon>delete_outline</mat-icon>
              </button>
            }
          </div>
        </div>
      }

      @if (canUpload()) {
        <mat-divider></mat-divider>
        <button mat-menu-item (click)="fileInput.click()">
          <mat-icon>add_circle_outline</mat-icon>
          <span>Add Version / Upload File(s)</span>
        </button>
      }
    </mat-menu>
  `,
  styles: [
    `
      :host {
        display: inline-flex;
        max-width: 100%;
      }

      .doc-chip {
        display: inline-flex;
        align-items: center;
        max-width: 196px;
        height: 26px;
        background: #f8fafc;
        border: 1px solid #cbd5e1;
        border-radius: 4px;
        overflow: hidden;
        transition: border-color 0.12s ease, background-color 0.12s ease;

        &:hover {
          border-color: #94a3b8;
          background: #f1f5f9;
        }
      }

      .doc-main {
        display: inline-flex;
        align-items: center;
        gap: 5px;
        min-width: 0;
        flex: 1;
        height: 100%;
        padding: 0 6px;
        background: transparent;
        border: none;
        cursor: pointer;
        color: var(--text-primary);
        font: inherit;
        font-size: 12px;
        text-align: left;
      }

      .doc-icon {
        font-size: 15px;
        width: 15px;
        height: 15px;
        flex-shrink: 0;

        &.tone-pdf {
          color: #dc2626;
        }
        &.tone-sheet {
          color: #15803d;
        }
        &.tone-doc {
          color: #1d4ed8;
        }
        &.tone-img {
          color: #7c3aed;
        }
        &.tone-file {
          color: #475569;
        }
      }

      .doc-name {
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        font-weight: 500;
      }

      .version-pill {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        height: 18px;
        padding: 0 5px;
        margin-right: 4px;
        border-radius: 3px;
        border: 1px solid #bfdbfe;
        background: #eff6ff;
        color: #1d4ed8;
        font: inherit;
        font-size: 10.5px;
        font-weight: 700;
        cursor: pointer;
        flex-shrink: 0;

        &:hover {
          background: #dbeafe;
        }
      }

      .doc-menu-trigger {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 22px;
        height: 100%;
        border: none;
        border-left: 1px solid #e2e8f0;
        background: transparent;
        color: #64748b;
        cursor: pointer;
        padding: 0;
        flex-shrink: 0;

        &:hover {
          background: #e2e8f0;
          color: #0f172a;
        }

        mat-icon {
          font-size: 15px;
          width: 15px;
          height: 15px;
        }
      }

      .attach-btn {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        height: 26px;
        padding: 0 8px;
        border: 1px dashed #cbd5e1;
        border-radius: 4px;
        background: transparent;
        color: #64748b;
        font: inherit;
        font-size: 12px;
        font-weight: 500;
        cursor: pointer;
        transition: all 0.12s ease;

        mat-icon {
          font-size: 14px;
          width: 14px;
          height: 14px;
        }

        &:hover {
          border-color: var(--brand);
          color: var(--brand);
          background: var(--brand-soft);
        }
      }

      .readonly-dash {
        color: #94a3b8;
        font-size: 12px;
        padding: 0 4px;
      }

      /* Compact Mode for Man-Days cell */
      .compact-doc-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        gap: 2px;
        height: 24px;
        min-width: 24px;
        padding: 0 5px;
        border-radius: 4px;
        font: inherit;
        font-size: 11px;
        font-weight: 600;
        cursor: pointer;
        transition: all 0.12s ease;

        mat-icon {
          font-size: 14px;
          width: 14px;
          height: 14px;
        }

        &.empty {
          border: 1px dashed #cbd5e1;
          background: transparent;
          color: #94a3b8;

          &:hover {
            border-color: var(--brand);
            color: var(--brand);
            background: var(--brand-soft);
          }
        }

        &.has-files {
          border: 1px solid #bfdbfe;
          background: #eff6ff;
          color: #1d4ed8;

          &:hover {
            background: #dbeafe;
          }
        }
      }

      /* Menu Version List */
      .menu-section-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 12px;
        padding: 6px 12px 8px;
        font-size: 11px;
        font-weight: 700;
        text-transform: uppercase;
        letter-spacing: 0.03em;
        color: var(--text-muted);
        border-bottom: 1px solid var(--border);
        min-width: 280px;
      }

      .menu-count {
        background: #f1f5f9;
        color: var(--text-secondary);
        padding: 1px 6px;
        border-radius: 3px;
        font-size: 10.5px;
      }

      .version-row {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 6px 10px;
        border-bottom: 1px solid #f1f5f9;

        &:hover {
          background: #f8fafc;
        }
      }

      .version-info-btn {
        display: flex;
        align-items: center;
        gap: 8px;
        min-width: 0;
        flex: 1;
        border: none;
        background: transparent;
        padding: 0;
        cursor: pointer;
        text-align: left;
        font: inherit;
      }

      .version-meta {
        min-width: 0;
        flex: 1;
      }

      .version-name {
        font-size: 12px;
        font-weight: 600;
        color: var(--text-primary);
        display: flex;
        align-items: center;
        gap: 5px;
        max-width: 190px;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }

      .latest-tag {
        font-size: 9.5px;
        font-weight: 700;
        text-transform: uppercase;
        background: #ecfdf5;
        color: #065f46;
        border: 1px solid #a7f3d0;
        padding: 0 4px;
        border-radius: 3px;
        flex-shrink: 0;
      }

      .version-sub {
        font-size: 10.5px;
        color: var(--text-muted);
      }

      .version-actions {
        display: inline-flex;
        align-items: center;
        gap: 2px;
        flex-shrink: 0;
      }

      .mini-icon-btn {
        display: inline-flex;
        align-items: center;
        justify-content: center;
        width: 24px;
        height: 24px;
        border: none;
        border-radius: 4px;
        background: transparent;
        color: var(--text-secondary);
        cursor: pointer;
        padding: 0;

        mat-icon {
          font-size: 15px;
          width: 15px;
          height: 15px;
        }

        &:hover {
          background: #e2e8f0;
          color: var(--text-primary);
        }

        &.danger:hover {
          background: var(--danger-soft);
          color: var(--danger);
        }
      }
    `,
  ],
})
export class DocumentCellComponent {
  readonly documents = input<DocumentAttachmentMeta[]>([]);
  readonly placeholderLabel = input<string>('Document');
  readonly compactMode = input<boolean>(false);
  readonly canUpload = input<boolean>(true);
  readonly canDelete = input<boolean>(true);

  readonly upload = output<File[]>();
  readonly preview = output<DocumentAttachmentMeta>();
  readonly download = output<DocumentAttachmentMeta>();
  readonly remove = output<DocumentAttachmentMeta>();

  protected readonly acceptedTypes = ACCEPTED_DOCUMENT_TYPES;
  protected readonly formatSize = formatFileSize;

  protected readonly latestDoc = computed(() => this.documents()[0] ?? null);

  protected readonly tooltipText = computed(() => {
    const docs = this.documents();
    const doc = docs[0];
    if (!doc) return '';
    const extra = docs.length > 1 ? ` (+${docs.length - 1} older version${docs.length > 2 ? 's' : ''})` : '';
    return `${doc.fileName} (${formatFileSize(doc.size)})${extra} — Click to preview`;
  });

  protected readonly compactTooltip = computed(() => {
    const docs = this.documents();
    if (docs.length === 0) return `Attach ${this.placeholderLabel()}`;
    const names = docs.map((d) => d.fileName).join(', ');
    return `${this.placeholderLabel()} (${docs.length}): ${names}`;
  });

  protected fileIconFor(fileName: string): string {
    const name = fileName.toLowerCase();
    if (name.endsWith('.pdf')) return 'picture_as_pdf';
    if (name.endsWith('.xls') || name.endsWith('.xlsx') || name.endsWith('.csv'))
      return 'table_chart';
    if (name.endsWith('.doc') || name.endsWith('.docx')) return 'description';
    if (/\.(png|jpg|jpeg|webp|gif)$/.test(name)) return 'image';
    return 'insert_drive_file';
  }

  protected iconToneFor(fileName: string): string {
    const name = fileName.toLowerCase();
    if (name.endsWith('.pdf')) return 'tone-pdf';
    if (name.endsWith('.xls') || name.endsWith('.xlsx') || name.endsWith('.csv'))
      return 'tone-sheet';
    if (name.endsWith('.doc') || name.endsWith('.docx')) return 'tone-doc';
    if (/\.(png|jpg|jpeg|webp|gif)$/.test(name)) return 'tone-img';
    return 'tone-file';
  }

  protected onFilesPicked(event: Event): void {
    const input = event.target as HTMLInputElement;
    const files = input.files ? Array.from(input.files) : [];
    input.value = '';
    if (files.length > 0) {
      this.upload.emit(files);
    }
  }
}
