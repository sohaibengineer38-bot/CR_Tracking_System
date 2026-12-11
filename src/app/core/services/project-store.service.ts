import { Injectable, computed, inject, signal } from '@angular/core';
import {
  ALL_DOCUMENT_CATEGORIES,
  ChangeRequestRecord,
  CrFormValue,
  CrStatus,
  DashboardStats,
  DocumentAttachmentMeta,
  DocumentCategory,
  ProjectBucket,
  ProjectSummaryRow,
  StoredDocumentRecord,
  TrackerFilterPreset,
  TrackerTabId,
  computeCrStats,
  isPendingSdSignOff,
  isPendingUat,
} from '../models/project.model';
import { IndexedDbService } from './indexed-db.service';
import { buildSampleSeedData } from '../data/sample-projects';

const SEEDED_META_KEY = 'hierarchy_seeded_v3';

function sortMostRecentFirst(list: ChangeRequestRecord[]): ChangeRequestRecord[] {
  return [...list].sort((a, b) => {
    const byCreated = b.createdAt.localeCompare(a.createdAt);
    if (byCreated !== 0) return byCreated;
    const byUpdated = b.updatedAt.localeCompare(a.updatedAt);
    if (byUpdated !== 0) return byUpdated;
    return b.code.localeCompare(a.code);
  });
}

function normalizeDocField(
  raw: DocumentAttachmentMeta | DocumentAttachmentMeta[] | null | undefined
): DocumentAttachmentMeta[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  return [raw];
}

function normalizeCrRecord(
  raw: Record<string, unknown>,
  fallbackProjectId: string
): ChangeRequestRecord {
  const status = (raw['crStatus'] ?? raw['projectStatus'] ?? 'Not Started') as CrStatus;
  return {
    id: String(raw['id']),
    projectId: String(raw['projectId'] || fallbackProjectId),
    code: String(raw['code'] ?? 'CR-001'),
    name: String(raw['name'] ?? 'Untitled CR'),
    crStatus: status,
    brdDocument: normalizeDocField(
      raw['brdDocument'] as DocumentAttachmentMeta | DocumentAttachmentMeta[] | null | undefined
    ),
    manDays:
      raw['manDays'] !== null && raw['manDays'] !== undefined ? Number(raw['manDays']) : null,
    manDaysBreakdown: normalizeDocField(
      raw['manDaysBreakdown'] as DocumentAttachmentMeta | DocumentAttachmentMeta[] | null | undefined
    ),
    purchaseOrder: normalizeDocField(
      raw['purchaseOrder'] as DocumentAttachmentMeta | DocumentAttachmentMeta[] | null | undefined
    ),
    sdDocument: normalizeDocField(
      raw['sdDocument'] as DocumentAttachmentMeta | DocumentAttachmentMeta[] | null | undefined
    ),
    sdStatus: (raw['sdStatus'] as ChangeRequestRecord['sdStatus']) ?? 'Not Started',
    devKickOffDate: (raw['devKickOffDate'] as string | null) ?? null,
    developmentStatus:
      (raw['developmentStatus'] as ChangeRequestRecord['developmentStatus']) ?? 'Not Started',
    testCases: normalizeDocField(
      raw['testCases'] as DocumentAttachmentMeta | DocumentAttachmentMeta[] | null | undefined
    ),
    uatStatus: (raw['uatStatus'] as ChangeRequestRecord['uatStatus']) ?? 'Not Started',
    remarks: String(raw['remarks'] ?? ''),
    createdAt: String(raw['createdAt'] ?? new Date().toISOString()),
    updatedAt: String(raw['updatedAt'] ?? new Date().toISOString()),
  };
}

@Injectable({ providedIn: 'root' })
export class ProjectStoreService {
  private readonly db = inject(IndexedDbService);

  private readonly _projectBuckets = signal<ProjectBucket[]>([]);
  private readonly _crs = signal<ChangeRequestRecord[]>([]);
  private readonly _activeProjectTabId = signal<TrackerTabId>('ALL');
  private readonly _loading = signal<boolean>(true);
  private readonly _error = signal<string | null>(null);
  private readonly _pendingFilterPreset = signal<TrackerFilterPreset | null>(null);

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

  /** Per-project summary rows for the unified Dashboard */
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
      let totalManDays = 0;

      for (const cr of bucketCrs) {
        totalManDays += cr.manDays ?? 0;
        if (cr.crStatus === 'In Progress') inProgress++;
        else if (cr.crStatus === 'Completed') completed++;
        else if (cr.crStatus === 'On Hold') onHold++;
        if (isPendingSdSignOff(cr)) pendingSdSignOff++;
        if (isPendingUat(cr)) pendingUat++;
      }

      return {
        project,
        totalCrs: bucketCrs.length,
        inProgress,
        completed,
        onHold,
        pendingSdSignOff,
        pendingUat,
        totalManDays,
      };
    });
  });

  private initPromise: Promise<void> | null = null;

  initialize(): Promise<void> {
    if (this.initPromise) {
      return this.initPromise;
    }

    this.initPromise = this.loadFromIndexedDb();
    return this.initPromise;
  }

  private async loadFromIndexedDb(): Promise<void> {
    this._loading.set(true);
    this._error.set(null);
    try {
      const seededV3 = await this.db.getMeta<boolean>(SEEDED_META_KEY);
      let buckets = await this.db.getAllProjectBuckets();
      const rawCrs = (await this.db.getAllCrs()) as unknown as Record<string, unknown>[];

      if (!seededV3) {
        // Detect if user had any custom CRs created in earlier prototype versions
        const customLegacyCrs = rawCrs.filter((r) => {
          const id = String(r['id'] ?? '');
          return id.length > 0 && !/^proj-0\d{2}$/.test(id);
        });

        await this.db.clearAll();
        const bundle = buildSampleSeedData();

        if (customLegacyCrs.length > 0) {
          const now = new Date().toISOString();
          const legacyBucket: ProjectBucket = {
            id: 'bucket-custom',
            name: 'General',
            code: 'GEN',
            description: 'Previously saved CR records migrated from earlier version',
            createdAt: now,
            updatedAt: now,
          };
          bundle.projectBuckets.unshift(legacyBucket);
          const migratedCustom = customLegacyCrs.map((raw) =>
            normalizeCrRecord(raw, legacyBucket.id)
          );
          bundle.crs.unshift(...migratedCustom);
        }

        await this.db.saveProjectBucketsBulk(bundle.projectBuckets);
        await this.db.saveCrsBulk(bundle.crs);
        await this.db.saveDocumentsBulk(bundle.documents);
        await this.db.setMeta(SEEDED_META_KEY, true);

        buckets = bundle.projectBuckets;
        this._projectBuckets.set(buckets);
        this._crs.set(sortMostRecentFirst(bundle.crs));
        this._activeProjectTabId.set(buckets[0]?.id ?? 'ALL');
        return;
      }

      buckets.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
      const fallbackBucketId = buckets[0]?.id ?? '';
      const normalizedCrs = rawCrs.map((raw) => normalizeCrRecord(raw, fallbackBucketId));

      this._projectBuckets.set(buckets);
      this._crs.set(sortMostRecentFirst(normalizedCrs));

      const currentTab = this._activeProjectTabId();
      if (currentTab === 'ALL' && buckets.length > 0) {
        this._activeProjectTabId.set(buckets[0].id);
      }
    } catch (err) {
      console.error('Failed to initialize IndexedDB store', err);
      this._error.set('Could not access local IndexedDB storage.');
    } finally {
      this._loading.set(false);
    }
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

  // --- Project Bucket CRUD ---

  async createProjectBucket(input: {
    name: string;
    code: string;
    description: string;
  }): Promise<ProjectBucket> {
    const now = new Date().toISOString();
    const cleanedName = input.name.trim();
    const cleanedCode =
      input.code.trim().toUpperCase() ||
      cleanedName
        .replace(/[^A-Za-z0-9]/g, '')
        .slice(0, 6)
        .toUpperCase() ||
      'PRJ';

    const bucket: ProjectBucket = {
      id: `bucket-${crypto.randomUUID()}`,
      name: cleanedName,
      code: cleanedCode,
      description: input.description.trim(),
      createdAt: now,
      updatedAt: now,
    };

    await this.db.saveProjectBucket(bucket);
    this._projectBuckets.update((list) => [...list, bucket]);
    this._activeProjectTabId.set(bucket.id);
    return bucket;
  }

  async updateProjectBucket(
    projectId: string,
    patch: { name: string; code: string; description: string }
  ): Promise<ProjectBucket | null> {
    const existing = this.getProjectBucketById(projectId);
    if (!existing) return null;

    const updated: ProjectBucket = {
      ...existing,
      name: patch.name.trim(),
      code: patch.code.trim().toUpperCase() || existing.code,
      description: patch.description.trim(),
      updatedAt: new Date().toISOString(),
    };

    await this.db.saveProjectBucket(updated);
    this._projectBuckets.update((list) => list.map((b) => (b.id === projectId ? updated : b)));
    return updated;
  }

  async deleteProjectBucket(projectId: string): Promise<void> {
    const childCrIds = this._crs()
      .filter((c) => c.projectId === projectId)
      .map((c) => c.id);

    await this.db.deleteProjectBucket(projectId, childCrIds);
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
    const now = new Date().toISOString();
    const id = `cr-${crypto.randomUUID()}`;

    const cr: ChangeRequestRecord = {
      id,
      projectId: formValue.projectId,
      code: formValue.code.trim() || this.generateNextCrCode(formValue.projectId),
      name: formValue.name.trim(),
      crStatus: formValue.crStatus,
      brdDocument: [],
      manDays:
        formValue.manDays !== null && formValue.manDays !== undefined
          ? Number(formValue.manDays)
          : null,
      manDaysBreakdown: [],
      purchaseOrder: [],
      sdDocument: [],
      sdStatus: formValue.sdStatus,
      devKickOffDate: formValue.devKickOffDate || null,
      developmentStatus: formValue.developmentStatus,
      testCases: [],
      uatStatus: formValue.uatStatus,
      remarks: formValue.remarks?.trim() ?? '',
      createdAt: now,
      updatedAt: now,
    };

    for (const category of ALL_DOCUMENT_CATEGORIES) {
      const files = stagedFiles?.[category] ?? [];
      const metas: DocumentAttachmentMeta[] = [];
      for (const file of files) {
        const storedDoc = this.buildStoredDocument(id, category, file, now);
        await this.db.saveDocument(storedDoc);
        metas.unshift(this.extractMeta(storedDoc));
      }
      cr[category] = metas;
    }

    await this.db.saveCr(cr);
    this._crs.update((list) => sortMostRecentFirst([cr, ...list]));
    this._activeProjectTabId.set(cr.projectId);
    return cr;
  }

  async updateCr(
    crId: string,
    patch: Partial<ChangeRequestRecord>,
    stagedAdds?: Partial<Record<DocumentCategory, File[]>>,
    stagedRemovals?: Partial<Record<DocumentCategory, string[]>>
  ): Promise<ChangeRequestRecord | null> {
    const existing = this.getCrById(crId);
    if (!existing) return null;

    const now = new Date().toISOString();
    const updated: ChangeRequestRecord = {
      ...existing,
      ...patch,
      id: existing.id,
      createdAt: existing.createdAt,
      updatedAt: now,
    };

    for (const category of ALL_DOCUMENT_CATEGORIES) {
      let docs = [...updated[category]];

      const removeIds = stagedRemovals?.[category] ?? [];
      if (removeIds.length > 0) {
        const removeSet = new Set(removeIds);
        for (const docId of removeIds) {
          await this.db.deleteDocument(docId);
        }
        docs = docs.filter((d) => !removeSet.has(d.id));
      }

      const newFiles = stagedAdds?.[category] ?? [];
      for (const file of newFiles) {
        const storedDoc = this.buildStoredDocument(crId, category, file, now);
        await this.db.saveDocument(storedDoc);
        docs.unshift(this.extractMeta(storedDoc));
      }

      updated[category] = docs;
    }

    await this.db.saveCr(updated);
    this._crs.update((list) => list.map((c) => (c.id === crId ? updated : c)));
    return updated;
  }

  async deleteCr(crId: string): Promise<void> {
    await this.db.deleteCr(crId);
    this._crs.update((list) => list.filter((c) => c.id !== crId));
  }

  async uploadDocuments(
    crId: string,
    category: DocumentCategory,
    files: File[]
  ): Promise<DocumentAttachmentMeta[]> {
    if (files.length === 0) return [];
    const updated = await this.updateCr(crId, {}, { [category]: files });
    return updated ? updated[category] : [];
  }

  async removeDocument(
    crId: string,
    category: DocumentCategory,
    docId: string
  ): Promise<void> {
    await this.updateCr(crId, {}, undefined, { [category]: [docId] });
  }

  async getDocumentRecord(docId: string): Promise<StoredDocumentRecord | undefined> {
    return this.db.getDocument(docId);
  }

  async downloadDocument(docId: string): Promise<boolean> {
    const doc = await this.db.getDocument(docId);
    if (!doc) return false;

    const url = URL.createObjectURL(doc.blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = doc.fileName;
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  }

  async resetSampleData(): Promise<void> {
    this._loading.set(true);
    try {
      await this.db.clearAll();
      const bundle = buildSampleSeedData();
      await this.db.saveProjectBucketsBulk(bundle.projectBuckets);
      await this.db.saveCrsBulk(bundle.crs);
      await this.db.saveDocumentsBulk(bundle.documents);
      await this.db.setMeta(SEEDED_META_KEY, true);
      this._projectBuckets.set(bundle.projectBuckets);
      this._crs.set(sortMostRecentFirst(bundle.crs));
      this._activeProjectTabId.set(bundle.projectBuckets[0]?.id ?? 'ALL');
    } finally {
      this._loading.set(false);
    }
  }

  private buildStoredDocument(
    crId: string,
    category: DocumentCategory,
    file: File,
    uploadedAt: string
  ): StoredDocumentRecord {
    return {
      id: `doc-${crypto.randomUUID()}`,
      crId,
      category,
      fileName: file.name,
      mimeType: file.type || this.inferMimeType(file.name),
      size: file.size,
      uploadedAt,
      blob: file,
    };
  }

  private extractMeta(doc: StoredDocumentRecord): DocumentAttachmentMeta {
    return {
      id: doc.id,
      category: doc.category,
      fileName: doc.fileName,
      mimeType: doc.mimeType,
      size: doc.size,
      uploadedAt: doc.uploadedAt,
    };
  }

  private inferMimeType(fileName: string): string {
    const lower = fileName.toLowerCase();
    if (lower.endsWith('.pdf')) return 'application/pdf';
    if (lower.endsWith('.png')) return 'image/png';
    if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
    if (lower.endsWith('.webp')) return 'image/webp';
    if (lower.endsWith('.csv')) return 'text/csv';
    if (lower.endsWith('.txt')) return 'text/plain';
    if (lower.endsWith('.docx'))
      return 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
    if (lower.endsWith('.xlsx'))
      return 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';
    return 'application/octet-stream';
  }
}
