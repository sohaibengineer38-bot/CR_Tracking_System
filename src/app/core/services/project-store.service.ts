import { Injectable, computed, inject, signal } from '@angular/core';
import { HttpClient } from '@angular/common/http';
import { firstValueFrom } from 'rxjs';
import {
  ALL_DOCUMENT_CATEGORIES,
  ChangeRequestRecord,
  CrFormValue,
  DashboardStats,
  DocumentAttachmentMeta,
  DocumentCategory,
  ProjectBucket,
  ProjectSummaryRow,
  TrackerFilterPreset,
  TrackerTabId,
  computeCrStats,
  isPendingSdSignOff,
  isPendingUat,
  isTimelineSlipped,
} from '../models/project.model';
import { AuthService } from './auth.service';

function sortMostRecentFirst(list: ChangeRequestRecord[]): ChangeRequestRecord[] {
  return [...list].sort((a, b) => {
    const byCreated = b.createdAt.localeCompare(a.createdAt);
    if (byCreated !== 0) return byCreated;
    const byUpdated = b.updatedAt.localeCompare(a.updatedAt);
    if (byUpdated !== 0) return byUpdated;
    return b.code.localeCompare(a.code);
  });
}

@Injectable({ providedIn: 'root' })
export class ProjectStoreService {
  private readonly http = inject(HttpClient);
  private readonly auth = inject(AuthService);

  private readonly _projectBuckets = signal<ProjectBucket[]>([]);
  private readonly _crs = signal<ChangeRequestRecord[]>([]);
  private readonly _activeProjectTabId = signal<TrackerTabId>('ALL');
  private readonly _loading = signal<boolean>(false);
  private readonly _error = signal<string | null>(null);
  private readonly _pendingFilterPreset = signal<TrackerFilterPreset | null>(null);
  private loaded = false;

  readonly projectBuckets = this._projectBuckets.asReadonly();
  readonly crs = this._crs.asReadonly();
  readonly activeProjectTabId = this._activeProjectTabId.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();
  readonly pendingFilterPreset = this._pendingFilterPreset.asReadonly();

  /** Unified Portfolio Dashboard KPIs across ALL Projects and CRs */
  readonly dashboardStats = computed<DashboardStats>(() =>
    computeCrStats(this._crs(), this._projectBuckets().length)
  );

  /** CR count per Project Bucket for fast tab badge lookup */
  readonly crCountByProject = computed<Record<string, number>>(() => {
    const counts: Record<string, number> = {};
    for (const bucket of this._projectBuckets()) {
      counts[bucket.id] = 0;
    }
    for (const cr of this._crs()) {
      counts[cr.projectId] = (counts[cr.projectId] ?? 0) + 1;
    }
    return counts;
  });

  /** Per-project summary rows for the unified Dashboard & All Projects tab */
  readonly projectSummaries = computed<ProjectSummaryRow[]>(() => {
    const buckets = this._projectBuckets();
    const allCrs = this._crs();

    return buckets.map((project) => {
      const bucketCrs = allCrs.filter((c) => c.projectId === project.id);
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

  async initialize(forceRefresh = false): Promise<void> {
    if (!this.auth.isAuthenticated()) {
      this.clearState();
      return;
    }
    if (this.loaded && !forceRefresh) {
      return;
    }

    this._loading.set(true);
    this._error.set(null);
    try {
      const [buckets, crs] = await Promise.all([
        firstValueFrom(this.http.get<ProjectBucket[]>('/api/projects')),
        firstValueFrom(this.http.get<ChangeRequestRecord[]>('/api/crs')),
      ]);

      this._projectBuckets.set(buckets);
      this._crs.set(sortMostRecentFirst(crs));
      this.loaded = true;

      const currentTab = this._activeProjectTabId();
      if (
        currentTab !== 'PROJECTS' &&
        currentTab !== 'ALL' &&
        !buckets.some((b) => b.id === currentTab)
      ) {
        this._activeProjectTabId.set(buckets[0]?.id ?? 'ALL');
      } else if (currentTab === 'ALL' && buckets.length > 0 && !forceRefresh) {
        this._activeProjectTabId.set(buckets[0].id);
      }
    } catch (err) {
      console.error('Failed to load projects/CRs from API', err);
      this._error.set('Could not load data from the backend API.');
    } finally {
      this._loading.set(false);
    }
  }

  clearState(): void {
    this.loaded = false;
    this._projectBuckets.set([]);
    this._crs.set([]);
    this._activeProjectTabId.set('ALL');
    this._error.set(null);
  }

  setActiveProjectTab(projectId: TrackerTabId): void {
    this._activeProjectTabId.set(projectId);
  }

  setPendingFilterPreset(preset: TrackerFilterPreset | null): void {
    this._pendingFilterPreset.set(preset);
  }

  consumePendingFilterPreset(): TrackerFilterPreset | null {
    const preset = this._pendingFilterPreset();
    this._pendingFilterPreset.set(null);
    return preset;
  }

  getProjectBucketById(id: string): ProjectBucket | undefined {
    return this._projectBuckets().find((p) => p.id === id);
  }

  getProjectName(projectId: string): string {
    return this.getProjectBucketById(projectId)?.name ?? 'Unassigned';
  }

  getCrById(id: string): ChangeRequestRecord | undefined {
    return this._crs().find((c) => c.id === id);
  }

  generateNextCrCode(projectId?: string): string {
    const bucket = projectId ? this.getProjectBucketById(projectId) : undefined;
    const prefix = bucket ? `${bucket.code.toUpperCase()}-CR-` : 'CR-';
    let maxNum = 0;

    const relevant = projectId
      ? this._crs().filter((c) => c.projectId === projectId)
      : this._crs();

    for (const cr of relevant) {
      const match = cr.code.match(/(\d+)$/);
      if (match) {
        const parsed = parseInt(match[1], 10);
        if (parsed > maxNum) maxNum = parsed;
      }
    }

    return `${prefix}${String(maxNum + 1).padStart(3, '0')}`;
  }

  // --- Project Bucket CRUD (Super Admin only on backend) ---

  async createProjectBucket(input: {
    name: string;
    code: string;
    description: string;
  }): Promise<ProjectBucket> {
    const created = await firstValueFrom(
      this.http.post<ProjectBucket>('/api/projects', input)
    );
    this._projectBuckets.update((list) => [...list, created]);
    this._activeProjectTabId.set(created.id);
    return created;
  }

  async updateProjectBucket(
    projectId: string,
    patch: { name: string; code: string; description: string }
  ): Promise<ProjectBucket> {
    const updated = await firstValueFrom(
      this.http.put<ProjectBucket>(`/api/projects/${projectId}`, patch)
    );
    this._projectBuckets.update((list) => list.map((b) => (b.id === projectId ? updated : b)));
    return updated;
  }

  async deleteProjectBucket(projectId: string): Promise<void> {
    await firstValueFrom(this.http.delete<void>(`/api/projects/${projectId}`));
    this._projectBuckets.update((list) => list.filter((b) => b.id !== projectId));
    this._crs.update((list) => list.filter((c) => c.projectId !== projectId));

    if (this._activeProjectTabId() === projectId) {
      const remaining = this._projectBuckets();
      this._activeProjectTabId.set(remaining[0]?.id ?? 'ALL');
    }
  }

  // --- Change Request CRUD ---

  async createCr(
    formValue: CrFormValue,
    stagedFiles?: Partial<Record<DocumentCategory, File[]>>
  ): Promise<ChangeRequestRecord> {
    let created = await firstValueFrom(
      this.http.post<ChangeRequestRecord>('/api/crs', {
        projectId: formValue.projectId,
        code: formValue.code.trim(),
        name: formValue.name.trim(),
        crStatus: formValue.crStatus,
        manDays: formValue.manDays,
        sdStatus: formValue.sdStatus,
        devKickOffDate: formValue.devKickOffDate,
        developmentStatus: formValue.developmentStatus,
        uatDate: formValue.uatDate,
        uatStatus: formValue.uatStatus,
        productionDate: formValue.productionDate,
        remarks: formValue.remarks?.trim() ?? '',
      })
    );

    if (stagedFiles) {
      for (const category of ALL_DOCUMENT_CATEGORIES) {
        const files = stagedFiles[category] ?? [];
        if (files.length > 0) {
          const docs = await this.uploadFilesToServer(created.id, category, files);
          created = { ...created, [category]: docs };
        }
      }
    }

    this._crs.update((list) => sortMostRecentFirst([created, ...list]));
    this._activeProjectTabId.set(created.projectId);
    return created;
  }

  async updateCr(
    crId: string,
    patch: Partial<ChangeRequestRecord>,
    stagedAdds?: Partial<Record<DocumentCategory, File[]>>,
    stagedRemovals?: Partial<Record<DocumentCategory, string[]>>
  ): Promise<ChangeRequestRecord | null> {
    const payload: Record<string, unknown> = {};

    if ('projectId' in patch) payload['projectId'] = patch.projectId;
    if ('code' in patch) payload['code'] = patch.code;
    if ('name' in patch) payload['name'] = patch.name;
    if ('crStatus' in patch) payload['crStatus'] = patch.crStatus;
    if ('manDays' in patch) {
      if (patch.manDays === null) {
        payload['clearManDays'] = true;
      } else {
        payload['manDays'] = patch.manDays;
      }
    }
    if ('sdStatus' in patch) payload['sdStatus'] = patch.sdStatus;
    if ('devKickOffDate' in patch) {
      if (patch.devKickOffDate === null) {
        payload['clearDevKickOffDate'] = true;
      } else {
        payload['devKickOffDate'] = patch.devKickOffDate;
      }
    }
    if ('developmentStatus' in patch) payload['developmentStatus'] = patch.developmentStatus;
    if ('uatDate' in patch) {
      if (patch.uatDate === null) {
        payload['clearUatDate'] = true;
      } else {
        payload['uatDate'] = patch.uatDate;
      }
    }
    if ('uatStatus' in patch) payload['uatStatus'] = patch.uatStatus;
    if ('productionDate' in patch) {
      if (patch.productionDate === null) {
        payload['clearProductionDate'] = true;
      } else {
        payload['productionDate'] = patch.productionDate;
      }
    }
    if ('remarks' in patch) payload['remarks'] = patch.remarks;

    let updated: ChangeRequestRecord | undefined;
    if (Object.keys(payload).length > 0) {
      updated = await firstValueFrom(
        this.http.patch<ChangeRequestRecord>(`/api/crs/${crId}`, payload)
      );
    } else {
      updated = this.getCrById(crId);
    }

    if (!updated) return null;

    if (stagedRemovals) {
      for (const category of ALL_DOCUMENT_CATEGORIES) {
        const removeIds = stagedRemovals[category] ?? [];
        for (const docId of removeIds) {
          await firstValueFrom(this.http.delete<void>(`/api/documents/${docId}`));
        }
        if (removeIds.length > 0) {
          const removeSet = new Set(removeIds);
          updated = {
            ...updated,
            [category]: updated[category].filter((d) => !removeSet.has(d.id)),
          };
        }
      }
    }

    if (stagedAdds) {
      for (const category of ALL_DOCUMENT_CATEGORIES) {
        const files = stagedAdds[category] ?? [];
        if (files.length > 0) {
          const docs = await this.uploadFilesToServer(crId, category, files);
          updated = { ...updated, [category]: docs };
        }
      }
    }

    this._crs.update((list) => list.map((c) => (c.id === crId ? updated! : c)));
    return updated;
  }

  async deleteCr(crId: string): Promise<void> {
    await firstValueFrom(this.http.delete<void>(`/api/crs/${crId}`));
    this._crs.update((list) => list.filter((c) => c.id !== crId));
  }

  async uploadDocuments(
    crId: string,
    category: DocumentCategory,
    files: File[]
  ): Promise<DocumentAttachmentMeta[]> {
    if (files.length === 0) return [];
    const docs = await this.uploadFilesToServer(crId, category, files);
    this._crs.update((list) =>
      list.map((c) =>
        c.id === crId ? { ...c, [category]: docs, updatedAt: new Date().toISOString() } : c
      )
    );
    return docs;
  }

  async removeDocument(
    crId: string,
    category: DocumentCategory,
    docId: string
  ): Promise<void> {
    await firstValueFrom(this.http.delete<void>(`/api/documents/${docId}`));
    this._crs.update((list) =>
      list.map((c) =>
        c.id === crId
          ? {
              ...c,
              [category]: c[category].filter((d) => d.id !== docId),
              updatedAt: new Date().toISOString(),
            }
          : c
      )
    );
  }

  async fetchDocumentBlob(docId: string): Promise<Blob> {
    return firstValueFrom(
      this.http.get(`/api/documents/${docId}/download?inline=true`, {
        responseType: 'blob',
      })
    );
  }

  async downloadDocument(docId: string, fileName?: string): Promise<boolean> {
    try {
      const blob = await firstValueFrom(
        this.http.get(`/api/documents/${docId}/download`, { responseType: 'blob' })
      );
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = fileName || 'document';
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      return true;
    } catch {
      return false;
    }
  }

  private async uploadFilesToServer(
    crId: string,
    category: DocumentCategory,
    files: File[]
  ): Promise<DocumentAttachmentMeta[]> {
    const formData = new FormData();
    for (const file of files) {
      formData.append('files', file, file.name);
    }
    return firstValueFrom(
      this.http.post<DocumentAttachmentMeta[]>(
        `/api/crs/${crId}/documents/${category}`,
        formData
      )
    );
  }
}
