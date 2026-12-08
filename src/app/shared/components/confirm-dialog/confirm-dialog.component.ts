import { Component, inject } from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogModule, MatDialogRef } from '@angular/material/dialog';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';

export interface ConfirmDialogData {
  title: string;
  message: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
}

@Component({
  selector: 'app-confirm-dialog',
  standalone: true,
  imports: [MatDialogModule, MatButtonModule, MatIconModule],
  template: `
    <div class="confirm-dialog">
      <div class="dialog-header">
        <div class="icon-wrap" [class.destructive]="data.destructive">
          <mat-icon>{{ data.destructive ? 'warning_amber' : 'help_outline' }}</mat-icon>
        </div>
        <h2>{{ data.title }}</h2>
      </div>

      <mat-dialog-content class="dialog-body">
        <p>{{ data.message }}</p>
      </mat-dialog-content>

      <mat-dialog-actions align="end" class="dialog-actions">
        <button mat-stroked-button (click)="dialogRef.close(false)">
          {{ data.cancelLabel || 'Cancel' }}
        </button>
        <button
          mat-flat-button
          [class.btn-danger]="data.destructive"
          [color]="data.destructive ? 'warn' : 'primary'"
          (click)="dialogRef.close(true)"
        >
          {{ data.confirmLabel || 'Confirm' }}
        </button>
      </mat-dialog-actions>
    </div>
  `,
  styles: [
    `
      .confirm-dialog {
        padding: 4px;
        min-width: 360px;
        max-width: 440px;
      }

      .dialog-header {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 16px 20px 8px;
      }

      .icon-wrap {
        width: 36px;
        height: 36px;
        border-radius: 8px;
        display: flex;
        align-items: center;
        justify-content: center;
        background: #eff6ff;
        color: #1d4ed8;
        flex-shrink: 0;
      }

      .icon-wrap.destructive {
        background: #fef2f2;
        color: #dc2626;
      }

      h2 {
        margin: 0;
        font-size: 16px;
        font-weight: 600;
        color: var(--text-primary);
      }

      .dialog-body p {
        margin: 0;
        color: var(--text-secondary);
        font-size: 13px;
        line-height: 1.5;
      }

      .dialog-actions {
        padding: 8px 20px 16px;
        gap: 8px;
      }

      .btn-danger {
        background-color: #dc2626 !important;
        color: #ffffff !important;
      }
    `,
  ],
})
export class ConfirmDialogComponent {
  protected readonly dialogRef = inject(MatDialogRef<ConfirmDialogComponent>);
  protected readonly data = inject<ConfirmDialogData>(MAT_DIALOG_DATA);
}
