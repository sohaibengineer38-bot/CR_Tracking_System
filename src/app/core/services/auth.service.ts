import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import {
  APP_ROLE_LABELS,
  AppRole,
  LoginResponse,
  UserProfile,
} from '../models/auth.model';
import { DocumentCategory } from '../models/project.model';

const TOKEN_STORAGE_KEY = 'cr_tracking_jwt_token';

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly router = inject(Router);

  private readonly _token = signal<string | null>(localStorage.getItem(TOKEN_STORAGE_KEY));
  private readonly _currentUser = signal<UserProfile | null>(null);
  private readonly _initialized = signal<boolean>(false);

  readonly token = this._token.asReadonly();
  readonly currentUser = this._currentUser.asReadonly();
  readonly initialized = this._initialized.asReadonly();

  readonly isAuthenticated = computed(() => Boolean(this._token() && this._currentUser()));
  readonly role = computed<AppRole | null>(() => this._currentUser()?.role ?? null);
  readonly roleLabel = computed<string>(() => {
    const r = this.role();
    return r ? APP_ROLE_LABELS[r] : '';
  });

  // Strict RBAC permission signals mirroring server-side enforcement
  readonly isSuperAdmin = computed(() => this.role() === 'SuperAdmin');
  readonly canViewFinancials = computed(
    () => this.role() === 'SuperAdmin' || this.role() === 'Admin'
  );
  readonly canManageProjects = computed(() => this.role() === 'SuperAdmin');
  readonly canManageUsers = computed(() => this.role() === 'SuperAdmin');
  readonly canCreateCr = computed(
    () => this.role() === 'SuperAdmin' || this.role() === 'Admin'
  );
  readonly canEditCrAllFields = computed(
    () => this.role() === 'SuperAdmin' || this.role() === 'Admin'
  );
  readonly canEditUatAndRemarks = computed(
    () => this.role() === 'SuperAdmin' || this.role() === 'Admin' || this.role() === 'QA'
  );
  readonly canUploadAllDocuments = computed(
    () => this.role() === 'SuperAdmin' || this.role() === 'Admin'
  );
  readonly canUploadTestCases = computed(
    () => this.role() === 'SuperAdmin' || this.role() === 'Admin' || this.role() === 'QA'
  );
  readonly canDelete = computed(() => this.role() === 'SuperAdmin');

  canUploadCategory(category: DocumentCategory): boolean {
    if (this.canUploadAllDocuments()) return true;
    return (
      (category === 'testCases' || category === 'remarksDocument') &&
      this.canUploadTestCases()
    );
  }

  private initPromise: Promise<void> | null = null;

  restoreSession(): Promise<void> {
    if (this.initPromise) return this.initPromise;
    this.initPromise = this.verifyStoredToken();
    return this.initPromise;
  }

  private async verifyStoredToken(): Promise<void> {
    const stored = this._token();
    if (!stored) {
      this._initialized.set(true);
      return;
    }

    try {
      const user = await firstValueFrom(this.http.get<UserProfile>('/api/auth/me'));
      this._currentUser.set(user);
    } catch {
      this.clearSessionState();
    } finally {
      this._initialized.set(true);
    }
  }

  async login(username: string, password: string): Promise<UserProfile> {
    const res = await firstValueFrom(
      this.http.post<LoginResponse>('/api/auth/login', {
        username: username.trim(),
        password,
      })
    );

    localStorage.setItem(TOKEN_STORAGE_KEY, res.token);
    this._token.set(res.token);
    this._currentUser.set(res.user);
    this._initialized.set(true);
    return res.user;
  }

  logout(redirectToLogin = true): void {
    this.clearSessionState();
    if (redirectToLogin) {
      this.router.navigate(['/login']);
    }
  }

  clearSessionState(): void {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    this._token.set(null);
    this._currentUser.set(null);
  }
}
