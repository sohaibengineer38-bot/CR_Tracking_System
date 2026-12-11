import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { HttpClient, HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { firstValueFrom } from 'rxjs';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatSnackBar, MatSnackBarModule } from '@angular/material/snack-bar';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  APP_ROLE_DESCRIPTIONS,
  APP_ROLE_LABELS,
  APP_ROLE_OPTIONS,
  AppRole,
  UserProfile,
} from '../../core/models/auth.model';
import { AuthService } from '../../core/services/auth.service';

@Component({
  selector: 'app-users-management',
  standalone: true,
  imports: [
    CommonModule,
    ReactiveFormsModule,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatSnackBarModule,
    MatTooltipModule,
  ],
  template: `
    <div class="users-page">
      <div class="page-header">
        <div>
          <h1>User &amp; Role Management</h1>
          <p class="subtitle">
            Super Admin control center — create accounts, assign roles, reset passwords, or
            disable users. Usernames are case-insensitive on login.
          </p>
        </div>
        <button mat-flat-button color="primary" (click)="showCreateForm.set(!showCreateForm())">
          <mat-icon>{{ showCreateForm() ? 'close' : 'person_add' }}</mat-icon>
          {{ showCreateForm() ? 'Cancel' : 'Create User' }}
        </button>
      </div>

      @if (showCreateForm()) {
        <form [formGroup]="createForm" (ngSubmit)="createUser()" class="panel create-panel">
          <h2>Create New User Account</h2>
          <div class="create-grid">
            <mat-form-field appearance="outline">
              <mat-label>Username (no spaces)</mat-label>
              <input matInput formControlName="username" placeholder="e.g. ali.hassan" />
              @if (createForm.controls.username.touched && createForm.controls.username.invalid) {
                <mat-error>Enter a valid username (3+ chars)</mat-error>
              }
            </mat-form-field>

            <mat-form-field appearance="outline">
              <mat-label>Full Name</mat-label>
              <input matInput formControlName="fullName" placeholder="e.g. Ali Hassan" />
            </mat-form-field>

            <mat-form-field appearance="outline">
              <mat-label>Assigned Role</mat-label>
              <mat-select formControlName="role">
                @for (r of roleOptions; track r) {
                  <mat-option [value]="r">{{ roleLabels[r] }}</mat-option>
                }
              </mat-select>
            </mat-form-field>

            <mat-form-field appearance="outline">
              <mat-label>Initial Password</mat-label>
              <input
                matInput
                type="password"
                formControlName="password"
                placeholder="Min 6 characters"
              />
              @if (createForm.controls.password.touched && createForm.controls.password.invalid) {
                <mat-error>Minimum 6 characters required</mat-error>
              }
            </mat-form-field>
          </div>

          @if (createError()) {
            <div class="inline-error">{{ createError() }}</div>
          }

          <div class="create-actions">
            <button mat-stroked-button type="button" (click)="showCreateForm.set(false)">
              Cancel
            </button>
            <button mat-flat-button color="primary" type="submit" [disabled]="saving()">
              <mat-icon>check</mat-icon>
              {{ saving() ? 'Creating...' : 'Create User' }}
            </button>
          </div>
        </form>
      }

      @if (resetTarget(); as target) {
        <form [formGroup]="resetForm" (ngSubmit)="submitResetPassword()" class="panel reset-panel">
          <div class="reset-head">
            <div>
              <h2>Reset Password for {{ target.username }}</h2>
              <p>Set a new password (Super Admin only).</p>
            </div>
            <button mat-icon-button type="button" (click)="resetTarget.set(null)">
              <mat-icon>close</mat-icon>
            </button>
          </div>
          <div class="reset-row">
            <mat-form-field appearance="outline" class="reset-field">
              <mat-label>New Password</mat-label>
              <input
                matInput
                type="password"
                formControlName="newPassword"
                placeholder="Minimum 6 characters"
              />
            </mat-form-field>
            <button mat-flat-button color="primary" type="submit" [disabled]="saving()">
              <mat-icon>vpn_key</mat-icon>
              Save New Password
            </button>
          </div>
        </form>
      }

      <div class="panel">
        <div class="panel-header">
          <h2>Registered Users ({{ users().length }})</h2>
          <button mat-stroked-button (click)="loadUsers()">
            <mat-icon>refresh</mat-icon>
            Refresh
          </button>
        </div>

        <div class="table-wrap">
          <table class="users-table">
            <thead>
              <tr>
                <th>Username</th>
                <th>Full Name</th>
                <th>Role</th>
                <th>Status</th>
                <th>Created</th>
                <th class="actions-col">Actions</th>
              </tr>
            </thead>
            <tbody>
              @for (u of users(); track u.id) {
                <tr [class.disabled-row]="!u.isActive">
                  <td>
                    <span class="username-chip">{{ u.username }}</span>
                    @if (u.id === auth.currentUser()?.id) {
                      <span class="you-tag">You</span>
                    }
                  </td>
                  <td>{{ u.fullName || '—' }}</td>
                  <td>
                    <select
                      class="role-select"
                      [value]="u.role"
                      [disabled]="u.id === auth.currentUser()?.id"
                      (change)="changeRole(u, $any($event.target).value)"
                    >
                      @for (r of roleOptions; track r) {
                        <option [value]="r">{{ roleLabels[r] }}</option>
                      }
                    </select>
                  </td>
                  <td>
                    <span class="status-pill" [class.active]="u.isActive" [class.inactive]="!u.isActive">
                      {{ u.isActive ? 'Active' : 'Disabled' }}
                    </span>
                  </td>
                  <td class="muted">{{ u.createdAt | date: 'dd MMM yyyy' }}</td>
                  <td class="actions-col">
                    <button
                      mat-stroked-button
                      class="mini-btn"
                      (click)="openResetPassword(u)"
                    >
                      <mat-icon>vpn_key</mat-icon>
                      Reset Password
                    </button>

                    @if (u.id !== auth.currentUser()?.id) {
                      <button
                        mat-stroked-button
                        class="mini-btn"
                        [class.danger-btn]="u.isActive"
                        (click)="toggleActive(u)"
                      >
                        <mat-icon>{{ u.isActive ? 'block' : 'check_circle_outline' }}</mat-icon>
                        {{ u.isActive ? 'Disable' : 'Enable' }}
                      </button>
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </div>

      <!-- Role Permissions Reference -->
      <div class="panel">
        <div class="panel-header">
          <h2>Role Access Rules</h2>
          <span class="muted">Enforced both in the Angular UI and on the ASP.NET Core API</span>
        </div>
        <div class="roles-grid">
          @for (r of roleOptions; track r) {
            <div class="role-card">
              <div class="role-card-title">{{ roleLabels[r] }}</div>
              <p>{{ roleDescriptions[r] }}</p>
            </div>
          }
        </div>
      </div>
    </div>
  `,
  styles: [
    `
      .users-page {
        max-width: 1180px;
        margin: 0 auto;
        padding: 16px 20px 32px;
        display: flex;
        flex-direction: column;
        gap: 14px;
      }

      .page-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 16px;
        flex-wrap: wrap;

        h1 {
          margin: 0;
          font-size: 18px;
          font-weight: 700;
        }

        .subtitle {
          margin: 2px 0 0;
          font-size: 12.5px;
          color: var(--text-muted);
        }
      }

      .panel {
        background: var(--surface);
        border: 1px solid var(--border);
        border-radius: var(--radius-md);
        box-shadow: var(--shadow-sm);
        padding: 16px 18px;
      }

      .panel-header {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 10px;
        margin-bottom: 12px;

        h2 {
          margin: 0;
          font-size: 14px;
          font-weight: 700;
        }
      }

      .create-panel h2,
      .reset-panel h2 {
        margin: 0 0 12px;
        font-size: 14px;
        font-weight: 700;
      }

      .create-grid {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 12px;
      }

      .create-actions {
        display: flex;
        justify-content: flex-end;
        gap: 8px;
        margin-top: 8px;
      }

      .inline-error {
        padding: 8px 10px;
        border-radius: 5px;
        background: #fef2f2;
        border: 1px solid #fecaca;
        color: #991b1b;
        font-size: 12px;
        margin-bottom: 8px;
      }

      .reset-panel {
        border-color: #bfdbfe;
        background: #f8fbff;
      }

      .reset-head {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        p {
          margin: 2px 0 10px;
          font-size: 12px;
          color: var(--text-muted);
        }
      }

      .reset-row {
        display: flex;
        align-items: center;
        gap: 12px;
        flex-wrap: wrap;
      }

      .reset-field {
        width: 280px;
      }

      .table-wrap {
        overflow-x: auto;
      }

      .users-table {
        width: 100%;
        border-collapse: collapse;
        font-size: 12.5px;

        th,
        td {
          padding: 9px 10px;
          border-bottom: 1px solid #edf2f7;
          text-align: left;
        }

        th {
          background: #f8fafc;
          font-size: 11px;
          text-transform: uppercase;
          letter-spacing: 0.03em;
          color: var(--text-muted);
        }

        tr.disabled-row td {
          opacity: 0.65;
        }
      }

      .username-chip {
        font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
        font-weight: 600;
        color: var(--brand);
        background: var(--brand-soft);
        padding: 2px 7px;
        border-radius: 4px;
      }

      .you-tag {
        margin-left: 6px;
        font-size: 10px;
        font-weight: 700;
        text-transform: uppercase;
        background: #e2e8f0;
        color: #334155;
        padding: 2px 5px;
        border-radius: 3px;
      }

      .role-select {
        height: 28px;
        padding: 0 8px;
        border: 1px solid var(--border-strong);
        border-radius: 4px;
        background: #ffffff;
        font: inherit;
        font-size: 12px;
        font-weight: 500;
        color: var(--text-primary);
      }

      .status-pill {
        font-size: 11px;
        font-weight: 600;
        padding: 2px 8px;
        border-radius: 4px;

        &.active {
          background: #ecfdf5;
          color: #065f46;
        }

        &.inactive {
          background: #fef2f2;
          color: #991b1b;
        }
      }

      .actions-col {
        text-align: right !important;
        white-space: nowrap;
      }

      .mini-btn {
        height: 28px !important;
        font-size: 11.5px !important;
        padding: 0 10px !important;
        margin-left: 6px;
      }

      .danger-btn {
        color: var(--danger) !important;
        border-color: #fecaca !important;
      }

      .muted {
        color: var(--text-muted);
        font-size: 12px;
      }

      .roles-grid {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 10px;
      }

      .role-card {
        border: 1px solid var(--border);
        border-radius: 6px;
        padding: 10px 12px;
        background: #f8fafc;

        .role-card-title {
          font-size: 12.5px;
          font-weight: 700;
          color: var(--text-primary);
          margin-bottom: 4px;
        }

        p {
          margin: 0;
          font-size: 11.5px;
          color: var(--text-secondary);
          line-height: 1.45;
        }
      }

      @media (max-width: 900px) {
        .create-grid,
        .roles-grid {
          grid-template-columns: repeat(2, minmax(0, 1fr));
        }
      }
    `,
  ],
})
export class UsersManagementComponent implements OnInit {
  private readonly http = inject(HttpClient);
  private readonly fb = inject(FormBuilder);
  private readonly snackBar = inject(MatSnackBar);
  protected readonly auth = inject(AuthService);

  protected readonly roleOptions = APP_ROLE_OPTIONS;
  protected readonly roleLabels = APP_ROLE_LABELS;
  protected readonly roleDescriptions = APP_ROLE_DESCRIPTIONS;

  protected readonly users = signal<UserProfile[]>([]);
  protected readonly showCreateForm = signal<boolean>(false);
  protected readonly resetTarget = signal<UserProfile | null>(null);
  protected readonly saving = signal<boolean>(false);
  protected readonly createError = signal<string | null>(null);

  protected readonly createForm = this.fb.group({
    username: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(80)]],
    fullName: ['', [Validators.maxLength(120)]],
    role: ['Team' as AppRole, [Validators.required]],
    password: ['', [Validators.required, Validators.minLength(6)]],
  });

  protected readonly resetForm = this.fb.group({
    newPassword: ['', [Validators.required, Validators.minLength(6)]],
  });

  ngOnInit(): void {
    this.loadUsers();
  }

  protected async loadUsers(): Promise<void> {
    try {
      const list = await firstValueFrom(this.http.get<UserProfile[]>('/api/users'));
      this.users.set(list);
    } catch {
      this.notify('Failed to load users list');
    }
  }

  protected async createUser(): Promise<void> {
    if (this.createForm.invalid) {
      this.createForm.markAllAsTouched();
      return;
    }

    this.saving.set(true);
    this.createError.set(null);
    try {
      const raw = this.createForm.getRawValue();
      const created = await firstValueFrom(
        this.http.post<UserProfile>('/api/users', {
          username: (raw.username ?? '').trim(),
          fullName: (raw.fullName ?? '').trim(),
          role: raw.role,
          password: raw.password,
        })
      );
      this.users.update((list) => [...list, created]);
      this.createForm.reset({ username: '', fullName: '', role: 'Team', password: '' });
      this.showCreateForm.set(false);
      this.notify(`User '${created.username}' created (${APP_ROLE_LABELS[created.role]})`);
    } catch (err) {
      if (err instanceof HttpErrorResponse) {
        this.createError.set(err.error?.message || 'Could not create user.');
      }
    } finally {
      this.saving.set(false);
    }
  }

  protected async changeRole(user: UserProfile, role: AppRole): Promise<void> {
    if (user.role === role) return;
    try {
      const updated = await firstValueFrom(
        this.http.patch<UserProfile>(`/api/users/${user.id}/role`, { role })
      );
      this.users.update((list) => list.map((u) => (u.id === user.id ? updated : u)));
      this.notify(`Role for ${user.username} set to ${APP_ROLE_LABELS[role]}`);
    } catch (err) {
      const msg = err instanceof HttpErrorResponse ? err.error?.message : null;
      this.notify(msg || 'Failed to update role');
      await this.loadUsers();
    }
  }

  protected async toggleActive(user: UserProfile): Promise<void> {
    try {
      const updated = await firstValueFrom(
        this.http.patch<UserProfile>(`/api/users/${user.id}/status`, {
          isActive: !user.isActive,
        })
      );
      this.users.update((list) => list.map((u) => (u.id === user.id ? updated : u)));
      this.notify(
        updated.isActive ? `Enabled ${user.username}` : `Disabled ${user.username}`
      );
    } catch (err) {
      const msg = err instanceof HttpErrorResponse ? err.error?.message : null;
      this.notify(msg || 'Failed to update user status');
    }
  }

  protected openResetPassword(user: UserProfile): void {
    this.resetTarget.set(user);
    this.resetForm.reset({ newPassword: '' });
  }

  protected async submitResetPassword(): Promise<void> {
    const target = this.resetTarget();
    if (!target || this.resetForm.invalid) {
      this.resetForm.markAllAsTouched();
      return;
    }

    this.saving.set(true);
    try {
      await firstValueFrom(
        this.http.post(`/api/users/${target.id}/reset-password`, {
          newPassword: this.resetForm.value.newPassword,
        })
      );
      this.resetTarget.set(null);
      this.notify(`Password updated for ${target.username}`);
    } catch (err) {
      const msg = err instanceof HttpErrorResponse ? err.error?.message : null;
      this.notify(msg || 'Failed to reset password');
    } finally {
      this.saving.set(false);
    }
  }

  private notify(message: string): void {
    this.snackBar.open(message, undefined, {
      duration: 2600,
      horizontalPosition: 'right',
      verticalPosition: 'bottom',
      panelClass: 'app-snackbar-success',
    });
  }
}
