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
            Super Admin control center — create accounts, edit roles, status, or passwords and click
            <strong>Save Changes</strong> to apply. Usernames are case-insensitive on login.
          </p>
        </div>
        <button mat-flat-button color="primary" (click)="toggleCreateForm()">
          <mat-icon>{{ showCreateForm() ? 'close' : 'person_add' }}</mat-icon>
          {{ showCreateForm() ? 'Cancel' : 'Create User' }}
        </button>
      </div>

      <!-- Create User Panel -->
      @if (showCreateForm()) {
        <form [formGroup]="createForm" (ngSubmit)="createUser()" class="panel create-panel">
          <h2>Create New User Account</h2>
          <div class="form-grid-4">
            <mat-form-field appearance="outline">
              <mat-label>Username (no spaces)</mat-label>
              <input matInput formControlName="username" placeholder="e.g. john.doe" />
              @if (createForm.controls.username.touched && createForm.controls.username.invalid) {
                <mat-error>Enter a valid username (3+ chars)</mat-error>
              }
            </mat-form-field>

            <mat-form-field appearance="outline">
              <mat-label>Full Name</mat-label>
              <input matInput formControlName="fullName" placeholder="e.g. John Doe" />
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

          @if (formError()) {
            <div class="inline-error">{{ formError() }}</div>
          }

          <div class="form-actions">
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

      <!-- Edit User Panel (Explicit Save Workflow) -->
      @if (editingUser(); as target) {
        <form [formGroup]="editForm" (ngSubmit)="saveUserChanges()" class="panel edit-panel">
          <div class="edit-head">
            <div>
              <h2>
                Edit User: <span class="username-chip">{{ target.username }}</span>
              </h2>
              <p>
                Modify Full Name, Role, Account Status, or set a New Password, then click
                <strong>Save Changes</strong> to apply.
              </p>
            </div>
            <button mat-icon-button type="button" aria-label="Close editor" (click)="cancelEdit()">
              <mat-icon>close</mat-icon>
            </button>
          </div>

          <div class="form-grid-4">
            <mat-form-field appearance="outline">
              <mat-label>Full Name</mat-label>
              <input matInput formControlName="fullName" placeholder="e.g. John Doe" />
            </mat-form-field>

            <mat-form-field appearance="outline">
              <mat-label>Role</mat-label>
              <mat-select formControlName="role">
                @for (r of roleOptions; track r) {
                  <mat-option [value]="r">{{ roleLabels[r] }}</mat-option>
                }
              </mat-select>
            </mat-form-field>

            <mat-form-field appearance="outline">
              <mat-label>Account Status</mat-label>
              <mat-select formControlName="isActive">
                <mat-option [value]="true">Active</mat-option>
                <mat-option [value]="false">Disabled</mat-option>
              </mat-select>
            </mat-form-field>

            <mat-form-field appearance="outline">
              <mat-label>New Password (Optional)</mat-label>
              <input
                matInput
                [type]="hideEditPassword() ? 'password' : 'text'"
                formControlName="newPassword"
                placeholder="Leave blank to keep current"
              />
              <button
                mat-icon-button
                matSuffix
                type="button"
                (click)="hideEditPassword.set(!hideEditPassword())"
              >
                <mat-icon>{{ hideEditPassword() ? 'visibility_off' : 'visibility' }}</mat-icon>
              </button>
              @if (editForm.controls.newPassword.touched && editForm.controls.newPassword.invalid) {
                <mat-error>Minimum 6 characters if changing password</mat-error>
              }
            </mat-form-field>
          </div>

          @if (editError()) {
            <div class="inline-error">{{ editError() }}</div>
          }

          <div class="form-actions">
            <button mat-stroked-button type="button" (click)="cancelEdit()">Cancel</button>
            <button mat-flat-button color="primary" type="submit" [disabled]="saving()">
              <mat-icon>save</mat-icon>
              {{ saving() ? 'Saving...' : 'Save Changes' }}
            </button>
          </div>
        </form>
      }

      <!-- Registered Users Table -->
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
                <th>Assigned Role</th>
                <th>Status</th>
                <th>Created</th>
                <th class="actions-col">Actions</th>
              </tr>
            </thead>
            <tbody>
              @for (u of users(); track u.id) {
                <tr
                  [class.disabled-row]="!u.isActive"
                  [class.editing-row]="editingUser()?.id === u.id"
                >
                  <td>
                    <span class="username-chip">{{ u.username }}</span>
                    @if (u.id === auth.currentUser()?.id) {
                      <span class="you-tag">You</span>
                    }
                  </td>
                  <td><strong>{{ u.fullName || '—' }}</strong></td>
                  <td>
                    <span class="role-badge" [class]="'role-badge role-' + u.role.toLowerCase()">
                      {{ roleLabels[u.role] || u.role }}
                    </span>
                  </td>
                  <td>
                    <span
                      class="status-pill"
                      [class.active]="u.isActive"
                      [class.inactive]="!u.isActive"
                    >
                      {{ u.isActive ? 'Active' : 'Disabled' }}
                    </span>
                  </td>
                  <td class="muted">{{ u.createdAt | date: 'dd MMM yyyy' }}</td>
                  <td class="actions-col">
                    <button mat-stroked-button class="mini-btn" (click)="startEditUser(u)">
                      <mat-icon>edit</mat-icon>
                      Edit / Reset Password
                    </button>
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
              <div class="role-card-title">
                <span class="role-badge" [class]="'role-badge role-' + r.toLowerCase()">
                  {{ roleLabels[r] }}
                </span>
              </div>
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
      .edit-panel h2 {
        margin: 0 0 12px;
        font-size: 14px;
        font-weight: 700;
        display: flex;
        align-items: center;
        gap: 8px;
      }

      .edit-panel {
        border-color: #93c5fd;
        background: #f8fbff;
      }

      .edit-head {
        display: flex;
        align-items: flex-start;
        justify-content: space-between;
        gap: 12px;

        h2 {
          margin-bottom: 3px;
        }

        p {
          margin: 0 0 14px;
          font-size: 12px;
          color: var(--text-muted);
        }
      }

      .form-grid-4 {
        display: grid;
        grid-template-columns: repeat(4, minmax(0, 1fr));
        gap: 12px;
      }

      .form-actions {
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

        tr.editing-row td {
          background: #eff6ff;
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

      .role-badge {
        display: inline-flex;
        align-items: center;
        font-size: 11.5px;
        font-weight: 700;
        padding: 3px 9px;
        border-radius: 4px;
        border: 1px solid transparent;

        &.role-superadmin {
          background: #dcfce7;
          color: #166534;
          border-color: #bbf7d0;
        }
        &.role-admin {
          background: #dbeafe;
          color: #1e40af;
          border-color: #bfdbfe;
        }
        &.role-qa {
          background: #fef3c7;
          color: #92400e;
          border-color: #fde68a;
        }
        &.role-team {
          background: #f1f5f9;
          color: #334155;
          border-color: #cbd5e1;
        }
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
          margin-bottom: 6px;
        }

        p {
          margin: 0;
          font-size: 11.5px;
          color: var(--text-secondary);
          line-height: 1.45;
        }
      }

      @media (max-width: 900px) {
        .form-grid-4,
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
  protected readonly editingUser = signal<UserProfile | null>(null);
  protected readonly hideEditPassword = signal<boolean>(true);
  protected readonly saving = signal<boolean>(false);
  protected readonly formError = signal<string | null>(null);
  protected readonly editError = signal<string | null>(null);

  protected readonly createForm = this.fb.group({
    username: ['', [Validators.required, Validators.minLength(3), Validators.maxLength(80)]],
    fullName: ['', [Validators.maxLength(120)]],
    role: ['Team' as AppRole, [Validators.required]],
    password: ['', [Validators.required, Validators.minLength(6)]],
  });

  protected readonly editForm = this.fb.group({
    fullName: ['', [Validators.maxLength(120)]],
    role: ['Team' as AppRole, [Validators.required]],
    isActive: [true, [Validators.required]],
    newPassword: ['', [Validators.minLength(6)]],
  });

  ngOnInit(): void {
    this.loadUsers();
  }

  protected toggleCreateForm(): void {
    this.editingUser.set(null);
    this.formError.set(null);
    this.showCreateForm.set(!this.showCreateForm());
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
    this.formError.set(null);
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
        this.formError.set(err.error?.message || 'Could not create user.');
      }
    } finally {
      this.saving.set(false);
    }
  }

  protected startEditUser(user: UserProfile): void {
    this.showCreateForm.set(false);
    this.editError.set(null);
    this.hideEditPassword.set(true);
    this.editingUser.set(user);

    this.editForm.reset({
      fullName: user.fullName,
      role: user.role,
      isActive: user.isActive,
      newPassword: '',
    });

    const isSelf = user.id === this.auth.currentUser()?.id;
    if (isSelf) {
      this.editForm.controls.role.disable();
      this.editForm.controls.isActive.disable();
    } else {
      this.editForm.controls.role.enable();
      this.editForm.controls.isActive.enable();
    }
  }

  protected cancelEdit(): void {
    this.editingUser.set(null);
    this.editError.set(null);
  }

  protected async saveUserChanges(): Promise<void> {
    const target = this.editingUser();
    if (!target) return;

    const raw = this.editForm.getRawValue();
    const pwd = (raw.newPassword ?? '').trim();
    if (pwd.length > 0 && pwd.length < 6) {
      this.editForm.controls.newPassword.markAsTouched();
      this.editError.set('New password must be at least 6 characters.');
      return;
    }

    this.saving.set(true);
    this.editError.set(null);
    try {
      const updated = await firstValueFrom(
        this.http.put<UserProfile>(`/api/users/${target.id}`, {
          fullName: (raw.fullName ?? '').trim(),
          role: raw.role,
          isActive: raw.isActive,
          newPassword: pwd.length > 0 ? pwd : null,
        })
      );

      this.users.update((list) => list.map((u) => (u.id === target.id ? updated : u)));
      this.editingUser.set(null);
      this.notify(`Saved changes for '${updated.username}' (${APP_ROLE_LABELS[updated.role]})`);
    } catch (err) {
      if (err instanceof HttpErrorResponse) {
        this.editError.set(err.error?.message || 'Failed to save user changes.');
      }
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
