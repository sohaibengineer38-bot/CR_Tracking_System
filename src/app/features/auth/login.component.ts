import { Component, inject, signal } from '@angular/core';
import { HttpErrorResponse } from '@angular/common/http';
import { FormBuilder, ReactiveFormsModule, Validators } from '@angular/forms';
import { Router } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatIconModule } from '@angular/material/icon';
import { AuthService } from '../../core/services/auth.service';
import { ProjectStoreService } from '../../core/services/project-store.service';

@Component({
  selector: 'app-login',
  standalone: true,
  imports: [
    ReactiveFormsModule,
    MatButtonModule,
    MatFormFieldModule,
    MatInputModule,
    MatIconModule,
  ],
  template: `
    <div class="login-page">
      <div class="login-card">
        <div class="brand-header">
          <div class="brand-icon">
            <mat-icon>view_kanban</mat-icon>
          </div>
          <div>
            <h1>CR &amp; Project Management</h1>
            <p>Sign in with your assigned username to access the tracker.</p>
          </div>
        </div>

        @if (errorMessage()) {
          <div class="error-banner" role="alert">
            <mat-icon>error_outline</mat-icon>
            <span>{{ errorMessage() }}</span>
          </div>
        }

        <form [formGroup]="form" (ngSubmit)="submit()" class="login-form">
          <mat-form-field appearance="outline">
            <mat-label>Username</mat-label>
            <mat-icon matPrefix>person_outline</mat-icon>
            <input
              matInput
              formControlName="username"
              autocomplete="username"
              placeholder="e.g. john.doe"
            />
            @if (form.controls.username.touched && form.controls.username.hasError('required')) {
              <mat-error>Username is required</mat-error>
            }
          </mat-form-field>

          <mat-form-field appearance="outline">
            <mat-label>Password</mat-label>
            <mat-icon matPrefix>lock_outline</mat-icon>
            <input
              matInput
              [type]="hidePassword() ? 'password' : 'text'"
              formControlName="password"
              autocomplete="current-password"
              placeholder="Enter password"
            />
            <button
              mat-icon-button
              matSuffix
              type="button"
              [attr.aria-label]="hidePassword() ? 'Show password' : 'Hide password'"
              (click)="hidePassword.set(!hidePassword())"
            >
              <mat-icon>{{ hidePassword() ? 'visibility_off' : 'visibility' }}</mat-icon>
            </button>
            @if (form.controls.password.touched && form.controls.password.hasError('required')) {
              <mat-error>Password is required</mat-error>
            }
          </mat-form-field>

          <button
            mat-flat-button
            color="primary"
            type="submit"
            class="submit-btn"
            [disabled]="submitting()"
          >
            <mat-icon>login</mat-icon>
            {{ submitting() ? 'Signing in...' : 'Sign In' }}
          </button>
        </form>

        <div class="login-footer">
          <mat-icon>verified_user</mat-icon>
          <span>Role-based access powered by ASP.NET Core &amp; MySQL. Usernames are not case-sensitive.</span>
        </div>
      </div>

      <footer class="login-brand-footer">
        Developed and Maintained by <strong>Sohaib Qamar</strong>
      </footer>
    </div>
  `,
  styles: [
    `
      .login-page {
        min-height: 100vh;
        display: flex;
        flex-direction: column;
        align-items: center;
        justify-content: center;
        gap: 18px;
        padding: 24px;
        background: linear-gradient(135deg, #0f172a 0%, #1e293b 55%, #1d4ed8 100%);
      }

      .login-brand-footer {
        font-size: 12px;
        color: rgba(226, 232, 240, 0.85);
        letter-spacing: 0.01em;

        strong {
          color: #ffffff;
          font-weight: 600;
        }
      }

      .login-card {
        width: 410px;
        max-width: 100%;
        background: #ffffff;
        border-radius: 10px;
        box-shadow: 0 20px 45px rgba(15, 23, 42, 0.35);
        padding: 28px 28px 22px;
        display: flex;
        flex-direction: column;
        gap: 18px;
      }

      .brand-header {
        display: flex;
        align-items: center;
        gap: 12px;

        h1 {
          margin: 0;
          font-size: 18px;
          font-weight: 700;
          color: var(--text-primary);
        }

        p {
          margin: 3px 0 0;
          font-size: 12.5px;
          color: var(--text-muted);
        }
      }

      .brand-icon {
        width: 42px;
        height: 42px;
        border-radius: 8px;
        background: #1d4ed8;
        color: #ffffff;
        display: flex;
        align-items: center;
        justify-content: center;
        flex-shrink: 0;

        mat-icon {
          font-size: 24px;
          width: 24px;
          height: 24px;
        }
      }

      .error-banner {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 10px 12px;
        border-radius: 6px;
        background: #fef2f2;
        border: 1px solid #fecaca;
        color: #991b1b;
        font-size: 12.5px;

        mat-icon {
          font-size: 18px;
          width: 18px;
          height: 18px;
          flex-shrink: 0;
        }
      }

      .login-form {
        display: flex;
        flex-direction: column;
        gap: 8px;
      }

      .submit-btn {
        height: 40px;
        font-size: 13.5px;
        font-weight: 600;
        margin-top: 4px;
      }

      .login-footer {
        display: flex;
        align-items: center;
        gap: 7px;
        padding-top: 12px;
        border-top: 1px solid var(--border);
        font-size: 11.5px;
        color: var(--text-muted);

        mat-icon {
          font-size: 16px;
          width: 16px;
          height: 16px;
          color: #15803d;
          flex-shrink: 0;
        }
      }
    `,
  ],
})
export class LoginComponent {
  private readonly fb = inject(FormBuilder);
  private readonly auth = inject(AuthService);
  private readonly store = inject(ProjectStoreService);
  private readonly router = inject(Router);

  protected readonly hidePassword = signal<boolean>(true);
  protected readonly submitting = signal<boolean>(false);
  protected readonly errorMessage = signal<string | null>(null);

  protected readonly form = this.fb.group({
    username: ['', [Validators.required]],
    password: ['', [Validators.required]],
  });

  protected async submit(): Promise<void> {
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.submitting.set(true);
    this.errorMessage.set(null);

    try {
      const { username, password } = this.form.getRawValue();
      await this.auth.login(username ?? '', password ?? '');
      await this.store.initialize(true);
      await this.router.navigate(['/tracker']);
    } catch (err) {
      if (err instanceof HttpErrorResponse) {
        this.errorMessage.set(
          err.error?.message ||
            (err.status === 0
              ? 'Cannot reach backend server. Ensure the ASP.NET Core API is running on port 5050.'
              : 'Invalid username or password.')
        );
      } else {
        this.errorMessage.set('Sign in failed. Please try again.');
      }
    } finally {
      this.submitting.set(false);
    }
  }
}
