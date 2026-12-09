import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    redirectTo: 'tracker',
  },
  {
    path: 'tracker',
    title: 'CR Tracker | Project & CR Management',
    loadComponent: () =>
      import('./features/tracker/project-tracker.component').then(
        (m) => m.ProjectTrackerComponent
      ),
  },
  {
    path: 'dashboard',
    title: 'Dashboard | Project & CR Management',
    loadComponent: () =>
      import('./features/dashboard/dashboard.component').then((m) => m.DashboardComponent),
  },
  {
    path: 'crs/new',
    title: 'Create CR | Project & CR Management',
    loadComponent: () =>
      import('./features/project-form/project-form.component').then((m) => m.ProjectFormComponent),
  },
  {
    path: 'crs/:id/edit',
    title: 'Edit CR | Project & CR Management',
    loadComponent: () =>
      import('./features/project-form/project-form.component').then((m) => m.ProjectFormComponent),
  },
  {
    path: 'crs/:id',
    title: 'CR Details | Project & CR Management',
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
