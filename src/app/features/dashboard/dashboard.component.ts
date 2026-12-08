import { Component, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import {
  DEVELOPMENT_STATUS_OPTIONS,
  PROJECT_STATUS_OPTIONS,
  ProjectRecord,
  SD_STATUS_OPTIONS,
  TrackerFilterPreset,
  UAT_STATUS_OPTIONS,
  isPendingSdSignOff,
  isPendingUat,
} from '../../core/models/project.model';
import { ProjectStoreService } from '../../core/services/project-store.service';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';

interface BreakdownRow {
  label: string;
  count: number;
  pct: number;
  tone: string;
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [CommonModule, RouterLink, MatButtonModule, MatIconModule, StatusBadgeComponent],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent {
  protected readonly store = inject(ProjectStoreService);
  private readonly router = inject(Router);

  protected readonly stats = this.store.dashboardStats;

  protected readonly projectBreakdown = computed<BreakdownRow[]>(() => {
    const projects = this.store.projects();
    const total = projects.length || 1;
    const tones: Record<string, string> = {
      'In Progress': '#2563eb',
      Completed: '#10b981',
      'Not Started': '#94a3b8',
      'On Hold': '#ea580c',
      Cancelled: '#dc2626',
    };
    return PROJECT_STATUS_OPTIONS.map((status) => {
      const count = projects.filter((p) => p.projectStatus === status).length;
      return { label: status, count, pct: Math.round((count / total) * 100), tone: tones[status] };
    });
  });

  protected readonly sdBreakdown = computed<BreakdownRow[]>(() => {
    const projects = this.store.projects();
    const total = projects.length || 1;
    const tones: Record<string, string> = {
      'Signed Off': '#10b981',
      'In Review': '#d97706',
      'In Preparation': '#f59e0b',
      'Not Started': '#94a3b8',
      'N/A': '#cbd5e1',
    };
    return SD_STATUS_OPTIONS.map((status) => {
      const count = projects.filter((p) => p.sdStatus === status).length;
      return { label: status, count, pct: Math.round((count / total) * 100), tone: tones[status] };
    });
  });

  protected readonly devBreakdown = computed<BreakdownRow[]>(() => {
    const projects = this.store.projects();
    const total = projects.length || 1;
    const tones: Record<string, string> = {
      Completed: '#10b981',
      'Code Review': '#7c3aed',
      'In Progress': '#2563eb',
      'Not Started': '#94a3b8',
      'On Hold': '#ea580c',
      Blocked: '#dc2626',
    };
    return DEVELOPMENT_STATUS_OPTIONS.map((status) => {
      const count = projects.filter((p) => p.developmentStatus === status).length;
      return { label: status, count, pct: Math.round((count / total) * 100), tone: tones[status] };
    });
  });

  protected readonly uatBreakdown = computed<BreakdownRow[]>(() => {
    const projects = this.store.projects();
    const total = projects.length || 1;
    const tones: Record<string, string> = {
      'Signed Off': '#10b981',
      Passed: '#16a34a',
      'In Progress': '#2563eb',
      'Pending UAT': '#d97706',
      'Failed / Rework': '#dc2626',
      'Not Started': '#94a3b8',
    };
    return UAT_STATUS_OPTIONS.map((status) => {
      const count = projects.filter((p) => p.uatStatus === status).length;
      return { label: status, count, pct: Math.round((count / total) * 100), tone: tones[status] };
    });
  });

  protected readonly attentionProjects = computed<
    Array<{ project: ProjectRecord; reason: string }>
  >(() => {
    return this.store
      .projects()
      .filter(
        (p) =>
          p.projectStatus !== 'Completed' &&
          p.projectStatus !== 'Cancelled' &&
          (isPendingSdSignOff(p) ||
            isPendingUat(p) ||
            p.purchaseOrder.length === 0 ||
            p.projectStatus === 'On Hold')
      )
      .map((project) => {
        const reasons: string[] = [];
        if (project.brdDocument.length === 0) reasons.push('Missing BRD');
        if (project.purchaseOrder.length === 0) reasons.push('Awaiting PO');
        if (isPendingSdSignOff(project)) reasons.push(`SD: ${project.sdStatus}`);
        if (isPendingUat(project)) reasons.push(`UAT: ${project.uatStatus}`);
        if (project.projectStatus === 'On Hold') reasons.push('On Hold');
        return { project, reason: reasons.join(' · ') };
      });
  });

  protected docPct(count: number): number {
    const total = this.stats().totalProjects;
    if (!total) return 0;
    return Math.round((count / total) * 100);
  }

  protected drillDown(preset: TrackerFilterPreset): void {
    this.store.setPendingFilterPreset(preset);
    this.router.navigate(['/tracker']);
  }
}
