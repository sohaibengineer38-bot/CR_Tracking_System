import { Component, OnInit, computed, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import {
  CR_STATUS_OPTIONS,
  ChangeRequestRecord,
  DEVELOPMENT_STATUS_OPTIONS,
  SD_STATUS_OPTIONS,
  TrackerFilterPreset,
  UAT_STATUS_OPTIONS,
  isPendingSdSignOff,
  isPendingUat,
} from '../../core/models/project.model';
import { ProjectStoreService } from '../../core/services/project-store.service';
import { AuthService } from '../../core/services/auth.service';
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
export class DashboardComponent implements OnInit {
  protected readonly store = inject(ProjectStoreService);
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  ngOnInit(): void {
    this.store.initialize();
  }

  protected readonly stats = this.store.dashboardStats;
  protected readonly projectSummaries = this.store.projectSummaries;

  protected readonly crBreakdown = computed<BreakdownRow[]>(() => {
    const crs = this.store.crs();
    const total = crs.length || 1;
    const tones: Record<string, string> = {
      'In Progress': '#2563eb',
      Completed: '#10b981',
      'Not Started': '#94a3b8',
      'On Hold': '#ea580c',
      Cancelled: '#dc2626',
    };
    return CR_STATUS_OPTIONS.map((status) => {
      const count = crs.filter((c) => c.crStatus === status).length;
      return { label: status, count, pct: Math.round((count / total) * 100), tone: tones[status] };
    });
  });

  protected readonly sdBreakdown = computed<BreakdownRow[]>(() => {
    const crs = this.store.crs();
    const total = crs.length || 1;
    const tones: Record<string, string> = {
      'Signed Off': '#10b981',
      'In Review': '#d97706',
      'In Preparation': '#f59e0b',
      'Not Started': '#94a3b8',
      'N/A': '#cbd5e1',
    };
    return SD_STATUS_OPTIONS.map((status) => {
      const count = crs.filter((c) => c.sdStatus === status).length;
      return { label: status, count, pct: Math.round((count / total) * 100), tone: tones[status] };
    });
  });

  protected readonly devBreakdown = computed<BreakdownRow[]>(() => {
    const crs = this.store.crs();
    const total = crs.length || 1;
    const tones: Record<string, string> = {
      Completed: '#10b981',
      'Code Review': '#7c3aed',
      'In Progress': '#2563eb',
      'Not Started': '#94a3b8',
      'On Hold': '#ea580c',
      Blocked: '#dc2626',
    };
    return DEVELOPMENT_STATUS_OPTIONS.map((status) => {
      const count = crs.filter((c) => c.developmentStatus === status).length;
      return { label: status, count, pct: Math.round((count / total) * 100), tone: tones[status] };
    });
  });

  protected readonly uatBreakdown = computed<BreakdownRow[]>(() => {
    const crs = this.store.crs();
    const total = crs.length || 1;
    const tones: Record<string, string> = {
      'Signed Off': '#10b981',
      Passed: '#16a34a',
      'In Progress': '#2563eb',
      'Pending UAT': '#d97706',
      'Failed / Rework': '#dc2626',
      'Not Started': '#94a3b8',
    };
    return UAT_STATUS_OPTIONS.map((status) => {
      const count = crs.filter((c) => c.uatStatus === status).length;
      return { label: status, count, pct: Math.round((count / total) * 100), tone: tones[status] };
    });
  });

  protected readonly attentionCrs = computed<
    Array<{ cr: ChangeRequestRecord; projectName: string; reason: string }>
  >(() => {
    const canSeeFin = this.auth.canViewFinancials();
    return this.store
      .crs()
      .filter(
        (c) =>
          c.crStatus !== 'Completed' &&
          c.crStatus !== 'Cancelled' &&
          (isPendingSdSignOff(c) ||
            isPendingUat(c) ||
            (canSeeFin && c.purchaseOrder.length === 0) ||
            c.crStatus === 'On Hold')
      )
      .map((cr) => {
        const reasons: string[] = [];
        if (cr.brdDocument.length === 0) reasons.push('Missing BRD');
        if (canSeeFin && cr.purchaseOrder.length === 0) reasons.push('Awaiting PO');
        if (isPendingSdSignOff(cr)) reasons.push(`SD: ${cr.sdStatus}`);
        if (isPendingUat(cr)) reasons.push(`UAT: ${cr.uatStatus}`);
        if (cr.crStatus === 'On Hold') reasons.push('On Hold');
        return {
          cr,
          projectName: this.store.getProjectName(cr.projectId),
          reason: reasons.join(' · '),
        };
      });
  });

  protected docPct(count: number): number {
    const total = this.stats().totalCrs;
    if (!total) return 0;
    return Math.round((count / total) * 100);
  }

  protected drillDown(preset: TrackerFilterPreset): void {
    this.store.setPendingFilterPreset({ projectId: 'ALL', ...preset });
    this.router.navigate(['/tracker']);
  }

  protected openProjectTab(projectId: string): void {
    this.store.setPendingFilterPreset({ projectId });
    this.router.navigate(['/tracker']);
  }
}
