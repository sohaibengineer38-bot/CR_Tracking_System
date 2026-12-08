import { Component, computed, input } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';

type BadgeTone = 'success' | 'info' | 'purple' | 'warning' | 'neutral' | 'hold' | 'danger';

const STATUS_TONE_MAP: Record<string, BadgeTone> = {
  Completed: 'success',
  'Signed Off': 'success',
  Passed: 'success',
  'In Progress': 'info',
  'Code Review': 'purple',
  'In Review': 'warning',
  'In Preparation': 'warning',
  'Pending UAT': 'warning',
  'On Hold': 'hold',
  'Not Started': 'neutral',
  'N/A': 'neutral',
  Blocked: 'danger',
  'Failed / Rework': 'danger',
  Cancelled: 'danger',
};

@Component({
  selector: 'app-status-badge',
  standalone: true,
  imports: [MatIconModule],
  template: `
    <span
      class="status-badge"
      [class]="'status-badge tone-' + tone()"
      [class.is-interactive]="interactive()"
    >
      <span class="dot"></span>
      <span class="label">{{ status() }}</span>
      @if (interactive()) {
        <mat-icon class="caret">expand_more</mat-icon>
      }
    </span>
  `,
  styles: [
    `
      :host {
        display: inline-flex;
        max-width: 100%;
      }

      .status-badge {
        display: inline-flex;
        align-items: center;
        gap: 6px;
        height: 24px;
        padding: 0 8px;
        border-radius: 4px;
        font-size: 12px;
        font-weight: 500;
        line-height: 1;
        white-space: nowrap;
        border: 1px solid transparent;
        user-select: none;
        transition: filter 0.12s ease, border-color 0.12s ease;
      }

      .status-badge.is-interactive {
        cursor: pointer;
        padding-right: 4px;
      }

      .status-badge.is-interactive:hover {
        filter: brightness(0.96);
        border-color: rgba(15, 23, 42, 0.16);
      }

      .dot {
        width: 6px;
        height: 6px;
        border-radius: 50%;
        flex-shrink: 0;
      }

      .caret {
        font-size: 15px;
        width: 15px;
        height: 15px;
        opacity: 0.65;
        margin-left: -2px;
      }

      .tone-success {
        background-color: #ecfdf5;
        color: #065f46;
        border-color: #a7f3d0;
        .dot {
          background-color: #10b981;
        }
      }

      .tone-info {
        background-color: #eff6ff;
        color: #1e40af;
        border-color: #bfdbfe;
        .dot {
          background-color: #2563eb;
        }
      }

      .tone-purple {
        background-color: #f5f3ff;
        color: #5b21b6;
        border-color: #ddd6fe;
        .dot {
          background-color: #7c3aed;
        }
      }

      .tone-warning {
        background-color: #fffbeb;
        color: #92400e;
        border-color: #fde68a;
        .dot {
          background-color: #d97706;
        }
      }

      .tone-hold {
        background-color: #fff7ed;
        color: #9a3412;
        border-color: #fed7aa;
        .dot {
          background-color: #ea580c;
        }
      }

      .tone-neutral {
        background-color: #f1f5f9;
        color: #475569;
        border-color: #e2e8f0;
        .dot {
          background-color: #94a3b8;
        }
      }

      .tone-danger {
        background-color: #fef2f2;
        color: #991b1b;
        border-color: #fecaca;
        .dot {
          background-color: #dc2626;
        }
      }
    `,
  ],
})
export class StatusBadgeComponent {
  readonly status = input.required<string>();
  readonly interactive = input<boolean>(false);

  protected readonly tone = computed<BadgeTone>(
    () => STATUS_TONE_MAP[this.status()] ?? 'neutral'
  );
}
