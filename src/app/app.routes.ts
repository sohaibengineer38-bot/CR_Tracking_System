import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    pathMatch: 'full',
    redirectTo: 'tracker',
  },
  {
    path: 'tracker',
    title: 'Project Tracker | CR Management',
    loadComponent: () =>
      import('./features/tracker/project-tracker.component').then(
        (m) => m.ProjectTrackerComponent
      ),
  },
  {
    path: 'dashboard',
    title: 'Dashboard | CR Management',
    loadComponent: () =>
      import('./features/dashboard/dashboard.component').then((m) => m.DashboardComponent),
  },
  {
    path: 'projects/new',
    title: 'Create Project | CR Management',
    loadComponent: () =>
      import('./features/project-form/project-form.component').then((m) => m.ProjectFormComponent),
  },
  {
    path: 'projects/:id/edit',
    title: 'Edit Project | CR Management',
    loadComponent: () =>
      import('./features/project-form/project-form.component').then((m) => m.ProjectFormComponent),
  },
  {
    path: 'projects/:id',
    title: 'Project Details | CR Management',
    loadComponent: () =>
      import('./features/project-details/project-details.component').then(
        (m) => m.ProjectDetailsComponent
      ),
  },
  {
    path: '**',
    redirectTo: 'tracker',
  },
];
