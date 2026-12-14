import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { MatDatepickerModule } from '@angular/material/datepicker';
import { MatTooltipModule } from '@angular/material/tooltip';
import {
  ChangeRequestRecord,
  DashboardStats,
  ProjectBucket,
  ProjectSummaryRow,
  TrackerFilterPreset,
  computeCrStats,
  getSlipReason,
  isPendingSdSignOff,
  isPendingUat,
  isTimelineSlipped,
} from '../../core/models/project.model';
import { ProjectStoreService } from '../../core/services/project-store.service';
import { AuthService } from '../../core/services/auth.service';
import { StatusBadgeComponent } from '../../shared/components/status-badge/status-badge.component';

export type DatePreset =
  | 'ALL'
  | 'THIS_MONTH'
  | 'LAST_MONTH'
  | 'THIS_QUARTER'
  | 'LAST_QUARTER'
  | 'THIS_YEAR'
  | 'CUSTOM';

interface DonutSegment {
  label: string;
  count: number;
  pct: number;
  color: string;
  dashArray: string;
  dashOffset: number;
}

interface StageBar {
  title: string;
  doneLabel: string;
  doneCount: number;
  donePct: number;
  activeLabel: string;
  activeCount: number;
  activePct: number;
  pendingLabel: string;
  pendingCount: number;
  pendingPct: number;
}

interface MonthlyBarPoint {
  monthKey: string; // YYYY-MM
  label: string; // e.g. Dec 2026
  shortLabel: string; // e.g. Dec
  created: number;
  completed: number;
  slipped: number;
  createdHeightPct: number;
  completedHeightPct: number;
}

@Component({
  selector: 'app-dashboard',
  standalone: true,
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    MatButtonModule,
    MatIconModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
    MatDatepickerModule,
    MatTooltipModule,
    StatusBadgeComponent,
  ],
  templateUrl: './dashboard.component.html',
  styleUrl: './dashboard.component.scss',
})
export class DashboardComponent implements OnInit {
  protected readonly store = inject(ProjectStoreService);
  protected readonly auth = inject(AuthService);
  private readonly router = inject(Router);

  protected readonly datePresets: ReadonlyArray<{ id: DatePreset; label: string }> = [
    { id: 'ALL', label: 'All Time' },
    { id: 'THIS_MONTH', label: 'This Month' },
    { id: 'LAST_MONTH', label: 'Last Month' },
    { id: 'THIS_QUARTER', label: 'This Quarter' },
    { id: 'LAST_QUARTER', label: 'Last Quarter' },
    { id: 'THIS_YEAR', label: 'This Year' },
    { id: 'CUSTOM', label: 'Custom Range' },
  ];

  protected readonly selectedProjectId = signal<string>('ALL');
  protected readonly selectedPreset = signal<DatePreset>('ALL');
  protected readonly customStartDate = signal<Date | null>(null);
  protected readonly customEndDate = signal<Date | null>(null);

  // Projects pagination: strictly 5 per page
  protected readonly projectsPageSize = 5;
  protected readonly projectsPageIndex = signal<number>(0);

  protected readonly selectedProject = computed<ProjectBucket | null>(() => {
    const id = this.selectedProjectId();
    if (id === 'ALL') return null;
    return this.store.projectBuckets().find((p) => p.id === id) ?? null;
  });

  protected readonly hasActiveFilters = computed(
    () => this.selectedProject() !== null || this.selectedPreset() !== 'ALL'
  );

  protected readonly projectCrCounts = computed<Record<string, number>>(() => {
    const map: Record<string, number> = {};
    for (const cr of this.store.crs()) {
      map[cr.projectId] = (map[cr.projectId] ?? 0) + 1;
    }
    return map;
  });

  ngOnInit(): void {
    this.store.initialize();
  }

  protected selectProject(projectId: string): void {
    this.selectedProjectId.set(projectId || 'ALL');
    this.projectsPageIndex.set(0);
  }

  protected resetFilters(): void {
    this.selectedProjectId.set('ALL');
    this.selectedPreset.set('ALL');
    this.customStartDate.set(null);
    this.customEndDate.set(null);
    this.projectsPageIndex.set(0);
  }

  protected selectPreset(preset: DatePreset): void {
    this.selectedPreset.set(preset);
    this.projectsPageIndex.set(0);
    if (preset === 'CUSTOM' && !this.customStartDate()) {
      const now = new Date();
      this.customStartDate.set(new Date(now.getFullYear(), now.getMonth(), 1));
      this.customEndDate.set(new Date(now.getFullYear(), now.getMonth() + 1, 0));
    }
  }

  protected readonly activeDateWindow = computed<{
    start: string | null;
    end: string | null;
    label: string;
  }>(() => {
    const preset = this.selectedPreset();
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth();

    const iso = (d: Date) =>
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    const pretty = (d: Date) =>
      d.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' });

    if (preset === 'ALL') {
      return { start: null, end: null, label: 'All Time' };
    }
    if (preset === 'THIS_MONTH') {
      const s = new Date(y, m, 1);
      const e = new Date(y, m + 1, 0);
      return { start: iso(s), end: iso(e), label: `${pretty(s)} – ${pretty(e)}` };
    }
    if (preset === 'LAST_MONTH') {
      const s = new Date(y, m - 1, 1);
      const e = new Date(y, m, 0);
      return { start: iso(s), end: iso(e), label: `${pretty(s)} – ${pretty(e)}` };
    }
    if (preset === 'THIS_QUARTER') {
      const qStart = Math.floor(m / 3) * 3;
      const s = new Date(y, qStart, 1);
      const e = new Date(y, qStart + 3, 0);
      return { start: iso(s), end: iso(e), label: `Q${Math.floor(m / 3) + 1} ${y} (${pretty(s)} – ${pretty(e)})` };
    }
    if (preset === 'LAST_QUARTER') {
      const curQ = Math.floor(m / 3);
      const prevQYear = curQ === 0 ? y - 1 : y;
      const prevQStart = curQ === 0 ? 9 : (curQ - 1) * 3;
      const s = new Date(prevQYear, prevQStart, 1);
      const e = new Date(prevQYear, prevQStart + 3, 0);
      return {
        start: iso(s),
        end: iso(e),
        label: `Q${prevQStart / 3 + 1} ${prevQYear} (${pretty(s)} – ${pretty(e)})`,
      };
    }
    if (preset === 'THIS_YEAR') {
      const s = new Date(y, 0, 1);
      const e = new Date(y, 11, 31);
      return { start: iso(s), end: iso(e), label: `Full Year ${y} (${pretty(s)} – ${pretty(e)})` };
    }

    const cs = this.customStartDate();
    const ce = this.customEndDate();
    const start = cs ? iso(cs) : null;
    const end = ce ? iso(ce) : null;
    const label =
      cs && ce
        ? `${pretty(cs)} – ${pretty(ce)}`
        : cs
          ? `From ${pretty(cs)}`
          : ce
            ? `Until ${pretty(ce)}`
            : 'Select Custom Dates';
    return { start, end, label };
  });

  /** CRs scoped to the selected project (or all projects when 'ALL') */
  protected readonly projectScopedCrs = computed<ChangeRequestRecord[]>(() => {
    const all = this.store.crs();
    const project = this.selectedProject();
    if (!project) return all;
    return all.filter((cr) => cr.projectId === project.id);
  });

  /** CRs filtered by both Project and Date Range (matches created date or milestone dates inside range) */
  protected readonly filteredCrs = computed<ChangeRequestRecord[]>(() => {
    const scoped = this.projectScopedCrs();
    const { start, end } = this.activeDateWindow();
    if (!start && !end) return scoped;

    return scoped.filter((cr) => {
      const refDate = (cr.createdAt || '').slice(0, 10);
      const inWindow = (d: string | null | undefined) => {
        if (!d) return false;
        if (start && d < start) return false;
        if (end && d > end) return false;
        return true;
      };
      return (
        inWindow(refDate) ||
        inWindow(cr.devKickOffDate) ||
        inWindow(cr.uatDate) ||
        inWindow(cr.productionDate)
      );
    });
  });

  protected readonly stats = computed<DashboardStats>(() =>
    computeCrStats(
      this.filteredCrs(),
      this.selectedProject() ? 1 : this.store.projectBuckets().length
    )
  );

  /** Clean SVG Donut chart for Overall CR Status (single-sight readable) */
  protected readonly donutSegments = computed<DonutSegment[]>(() => {
    const crs = this.filteredCrs();
    const total = crs.length;
    const circumference = 2 * Math.PI * 52; // r = 52 => ~326.73

    const defs: Array<{ label: string; color: string }> = [
      { label: 'Completed', color: '#16a34a' },
      { label: 'In Progress', color: '#2563eb' },
      { label: 'Not Started', color: '#94a3b8' },
      { label: 'On Hold', color: '#ea580c' },
      { label: 'Cancelled', color: '#dc2626' },
    ];

    let offset = 0;
    return defs.map((d) => {
      const count = crs.filter((c) => c.crStatus === d.label).length;
      const pct = total > 0 ? Math.round((count / total) * 100) : 0;
      const segLen = total > 0 ? (count / total) * circumference : 0;
      const segment: DonutSegment = {
        label: d.label,
        count,
        pct,
        color: d.color,
        dashArray: `${segLen.toFixed(2)} ${(circumference - segLen).toFixed(2)}`,
        dashOffset: -offset,
      };
      offset += segLen;
      return segment;
    });
  });

  protected readonly completionRatePct = computed(() => {
    const s = this.stats();
    return s.totalCrs > 0 ? Math.round((s.completed / s.totalCrs) * 100) : 0;
  });

  /** Simplified 3-bucket Phase Progress bars (SD, Development, UAT) */
  protected readonly stageBars = computed<StageBar[]>(() => {
    const crs = this.filteredCrs();
    const total = crs.length || 1;
    const pct = (n: number) => Math.round((n / total) * 100);

    const sdDone = crs.filter((c) => c.sdStatus === 'Signed Off' || c.sdStatus === 'N/A').length;
    const sdActive = crs.filter(
      (c) => c.sdStatus === 'In Review' || c.sdStatus === 'In Preparation'
    ).length;
    const sdPending = crs.length - sdDone - sdActive;

    const devDone = crs.filter((c) => c.developmentStatus === 'Completed').length;
    const devActive = crs.filter(
      (c) => c.developmentStatus === 'In Progress' || c.developmentStatus === 'Code Review'
    ).length;
    const devPending = crs.length - devDone - devActive;

    const uatDone = crs.filter(
      (c) => c.uatStatus === 'Signed Off' || c.uatStatus === 'Passed'
    ).length;
    const uatActive = crs.filter(
      (c) => c.uatStatus === 'Pending UAT' || c.uatStatus === 'In Progress'
    ).length;
    const uatPending = crs.length - uatDone - uatActive;

    return [
      {
        title: 'SD Sign-Off Stage',
        doneLabel: 'Signed Off / N/A',
        doneCount: sdDone,
        donePct: pct(sdDone),
        activeLabel: 'Prep / In Review',
        activeCount: sdActive,
        activePct: pct(sdActive),
        pendingLabel: 'Not Started',
        pendingCount: sdPending,
        pendingPct: pct(sdPending),
      },
      {
        title: 'Development Stage',
        doneLabel: 'Completed',
        doneCount: devDone,
        donePct: pct(devDone),
        activeLabel: 'In Progress / Review',
        activeCount: devActive,
        activePct: pct(devActive),
        pendingLabel: 'Not Started / Hold',
        pendingCount: devPending,
        pendingPct: pct(devPending),
      },
      {
        title: 'UAT & Release Stage',
        doneLabel: 'Passed / Signed Off',
        doneCount: uatDone,
        donePct: pct(uatDone),
        activeLabel: 'Pending / Active UAT',
        activeCount: uatActive,
        activePct: pct(uatActive),
        pendingLabel: 'Not Started / Rework',
        pendingCount: uatPending,
        pendingPct: pct(uatPending),
      },
    ];
  });

  /** Simple 6-Month Trend & This Month vs Last Month Comparison (respects Project filter) */
  protected readonly monthlyTrend = computed<MonthlyBarPoint[]>(() => {
    const scopedCrs = this.projectScopedCrs();
    const now = new Date();
    const months: Array<{ key: string; label: string; shortLabel: string }> = [];

    for (let i = 5; i >= 0; i--) {
      const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
      const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
      const label = d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
      const shortLabel = d.toLocaleDateString('en-US', { month: 'short' });
      months.push({ key, label, shortLabel });
    }

    const raw = months.map((m) => {
      const created = scopedCrs.filter((c) => (c.createdAt || '').startsWith(m.key)).length;
      const completed = scopedCrs.filter(
        (c) =>
          c.crStatus === 'Completed' &&
          ((c.productionDate || '').startsWith(m.key) || (c.updatedAt || '').startsWith(m.key))
      ).length;
      const slipped = scopedCrs.filter(
        (c) =>
          isTimelineSlipped(c) &&
          ((c.uatDate || '').startsWith(m.key) || (c.productionDate || '').startsWith(m.key))
      ).length;
      return { ...m, created, completed, slipped };
    });

    const maxVal = Math.max(1, ...raw.map((r) => Math.max(r.created, r.completed)));
    return raw.map((r) => ({
      monthKey: r.key,
      label: r.label,
      shortLabel: r.shortLabel,
      created: r.created,
      completed: r.completed,
      slipped: r.slipped,
      createdHeightPct: r.created > 0 ? Math.max(10, Math.round((r.created / maxVal) * 100)) : 3,
      completedHeightPct:
        r.completed > 0 ? Math.max(10, Math.round((r.completed / maxVal) * 100)) : 3,
    }));
  });

  protected readonly monthComparison = computed(() => {
    const trend = this.monthlyTrend();
    const cur = trend[trend.length - 1];
    const prev = trend[trend.length - 2];
    return {
      currentLabel: cur?.label ?? 'This Month',
      previousLabel: prev?.label ?? 'Last Month',
      createdCurrent: cur?.created ?? 0,
      createdPrevious: prev?.created ?? 0,
      createdDelta: (cur?.created ?? 0) - (prev?.created ?? 0),
      completedCurrent: cur?.completed ?? 0,
      completedPrevious: prev?.completed ?? 0,
      completedDelta: (cur?.completed ?? 0) - (prev?.completed ?? 0),
    };
  });

  /** Projects Summary computed for the active Project & Date filters */
  protected readonly projectSummaries = computed<ProjectSummaryRow[]>(() => {
    const selected = this.selectedProject();
    const buckets = selected ? [selected] : this.store.projectBuckets();
    const crs = this.filteredCrs();

    return buckets.map((project) => {
      const bucketCrs = crs.filter((c) => c.projectId === project.id);
      let inProgress = 0;
      let completed = 0;
      let onHold = 0;
      let pendingSdSignOff = 0;
      let pendingUat = 0;
      let slippedTimeline = 0;
      let totalManDays = 0;

      for (const cr of bucketCrs) {
        totalManDays += cr.manDays ?? 0;
        if (cr.crStatus === 'In Progress') inProgress++;
        else if (cr.crStatus === 'Completed') completed++;
        else if (cr.crStatus === 'On Hold') onHold++;
        if (isPendingSdSignOff(cr)) pendingSdSignOff++;
        if (isPendingUat(cr)) pendingUat++;
        if (isTimelineSlipped(cr)) slippedTimeline++;
      }

      return {
        project,
        totalCrs: bucketCrs.length,
        inProgress,
        completed,
        onHold,
        pendingSdSignOff,
        pendingUat,
        slippedTimeline,
        totalManDays,
      };
    });
  });

  protected readonly totalProjectPages = computed(() =>
    Math.max(1, Math.ceil(this.projectSummaries().length / this.projectsPageSize))
  );

  protected readonly safePageIndex = computed(() =>
    Math.min(this.projectsPageIndex(), this.totalProjectPages() - 1)
  );

  protected readonly pagedProjectSummaries = computed(() => {
    const start = this.safePageIndex() * this.projectsPageSize;
    return this.projectSummaries().slice(start, start + this.projectsPageSize);
  });

  protected readonly pageNumbers = computed(() =>
    Array.from({ length: this.totalProjectPages() }, (_, i) => i)
  );

  protected goToProjectsPage(page: number): void {
    const max = this.totalProjectPages() - 1;
    this.projectsPageIndex.set(Math.max(0, Math.min(page, max)));
  }

  protected readonly attentionCrs = computed<
    Array<{ cr: ChangeRequestRecord; projectName: string; reason: string; isSlipped: boolean }>
  >(() => {
    const canSeeFin = this.auth.canViewFinancials();
    return this.filteredCrs()
      .filter(
        (c) =>
          c.crStatus !== 'Completed' &&
          c.crStatus !== 'Cancelled' &&
          (isTimelineSlipped(c) ||
            isPendingSdSignOff(c) ||
            isPendingUat(c) ||
            (canSeeFin && c.purchaseOrder.length === 0) ||
            c.crStatus === 'On Hold')
      )
      .sort((a, b) => Number(isTimelineSlipped(b)) - Number(isTimelineSlipped(a)))
      .map((cr) => {
        const slipped = isTimelineSlipped(cr);
        const reasons: string[] = [];
        if (slipped) reasons.push(getSlipReason(cr));
        if (cr.brdDocument.length === 0) reasons.push('Missing BRD');
        if (canSeeFin && cr.purchaseOrder.length === 0) reasons.push('Awaiting PO');
        if (isPendingSdSignOff(cr)) reasons.push(`SD: ${cr.sdStatus}`);
        if (isPendingUat(cr)) reasons.push(`UAT: ${cr.uatStatus}`);
        if (cr.crStatus === 'On Hold') reasons.push('On Hold');
        return {
          cr,
          projectName: this.store.getProjectName(cr.projectId),
          reason: reasons.join(' · '),
          isSlipped: slipped,
        };
      });
  });

  protected docPct(count: number): number {
    const total = this.stats().totalCrs;
    if (!total) return 0;
    return Math.round((count / total) * 100);
  }

  protected drillDown(preset: TrackerFilterPreset): void {
    const project = this.selectedProject();
    this.store.setPendingFilterPreset({ projectId: project ? project.id : 'ALL', ...preset });
    this.router.navigate(['/tracker']);
  }

  protected openProjectTab(projectId: string): void {
    this.store.setPendingFilterPreset({ projectId });
    this.router.navigate(['/tracker']);
  }

  protected openCurrentTracker(): void {
    const project = this.selectedProject();
    if (project) {
      this.openProjectTab(project.id);
    } else {
      this.router.navigate(['/tracker']);
    }
  }
}
