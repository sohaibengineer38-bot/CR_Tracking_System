export type AppRole = 'SuperAdmin' | 'Admin' | 'QA' | 'Team';

export interface UserProfile {
  id: string;
  username: string;
  fullName: string;
  role: AppRole;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface LoginResponse {
  token: string;
  user: UserProfile;
}

export interface CreateUserPayload {
  username: string;
  fullName: string;
  password: string;
  role: AppRole;
}

export const APP_ROLE_OPTIONS: readonly AppRole[] = ['SuperAdmin', 'Admin', 'QA', 'Team'];

export const APP_ROLE_LABELS: Record<AppRole, string> = {
  SuperAdmin: 'Super Admin',
  Admin: 'Admin',
  QA: 'QA',
  Team: 'Team',
};

export const APP_ROLE_DESCRIPTIONS: Record<AppRole, string> = {
  SuperAdmin: 'Full access: manage users, passwords, projects, CRs, Man-Days/PO, uploads & deletes.',
  Admin: 'View all (including Man-Days & PO), create/edit CRs & upload docs. Cannot delete or add projects.',
  QA: 'View CRs (Man-Days & PO hidden), upload Test Cases, and update UAT Status & Remarks.',
  Team: 'Read-only access (Man-Days & PO hidden). Cannot modify or upload.',
};
