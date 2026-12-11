import { Routes } from '@angular/router';
import {
  authGuard,
  crEditorGuard,
  guestOnlyGuard,
  superAdminGuard,
} from './core/guards/auth.guards';

export const routes: Routes = [
  {
    path: 'login',
    title: 'Sign In | Project & CR Management',
    canActivate: [guestOnlyGuard],
    loadComponent: () =>
      import('./features/auth/login.component').then((m) => m.LoginComponent),
  },
  {
    path: '',
    pathMatch: 'full',
    redirectTo: 'tracker',
  },
  {
    path: 'tracker',
    title: 'CR Tracker | Project & CR Management',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/tracker/project-tracker.component').then(
        (m) => m.ProjectTrackerComponent
      ),
  },
  {
    path: 'dashboard',
    title: 'Dashboard | Project & CR Management',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/dashboard/dashboard.component').then((m) => m.DashboardComponent),
  },
  {
    path: 'users',
    title: 'Users & Roles | Project & CR Management',
    canActivate: [superAdminGuard],
    loadComponent: () =>
      import('./features/users/users-management.component').then(
        (m) => m.UsersManagementComponent
      ),
  },
  {
    path: 'crs/new',
    title: 'Create CR | Project & CR Management',
    canActivate: [crEditorGuard],
    loadComponent: () =>
      import('./features/project-form/project-form.component').then((m) => m.ProjectFormComponent),
  },
  {
    path: 'crs/:id/edit',
    title: 'Edit CR | Project & CR Management',
    canActivate: [crEditorGuard],
    loadComponent: () =>
      import('./features/project-form/project-form.component').then((m) => m.ProjectFormComponent),
  },
  {
    path: 'crs/:id',
    title: 'CR Details | Project & CR Management',
    canActivate: [authGuard],
    loadComponent: () =>
      import('./features/project-details/project-details.component').then(
        (m) => m.ProjectDetailsComponent
      ),
  },
  // Backwards-compatible aliases
  {
    path: 'projects/new',
    redirectTo: 'crs/new',
    pathMatch: 'full',
  },
  {
    path: 'projects/:id/edit',
    redirectTo: 'crs/:id/edit',
  },
  {
    path: 'projects/:id',
    redirectTo: 'crs/:id',
  },
  {
    path: '**',
    redirectTo: 'tracker',
  },
];
