import { Injectable, computed, inject, signal } from '@angular/core';
import {
  ALL_DOCUMENT_CATEGORIES,
  DashboardStats,
  DocumentAttachmentMeta,
  DocumentCategory,
  ProjectFormValue,
  ProjectRecord,
  StoredDocumentRecord,
  TrackerFilterPreset,
  isPendingSdSignOff,
  isPendingUat,
} from '../models/project.model';
import { IndexedDbService } from './indexed-db.service';
import { buildSampleSeedData } from '../data/sample-projects';

const SEEDED_META_KEY = 'sample_data_seeded_v2';

function sortMostRecentFirst(list: ProjectRecord[]): ProjectRecord[] {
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

function normalizeProjectRecord(raw: Record<string, unknown>): {
  record: ProjectRecord;
  migrated: boolean;
} {
  const needsMigration =
    !Array.isArray(raw['brdDocument']) ||
    !Array.isArray(raw['manDaysBreakdown']) ||
    !Array.isArray(raw['purchaseOrder']) ||
    !Array.isArray(raw['sdDocument']) ||
    !Array.isArray(raw['testCases']);

  const record: ProjectRecord = {
    ...(raw as unknown as ProjectRecord),
    brdDocument: normalizeDocField(
      raw['brdDocument'] as DocumentAttachmentMeta | DocumentAttachmentMeta[] | null | undefined
    ),
    manDaysBreakdown: normalizeDocField(
      raw['manDaysBreakdown'] as DocumentAttachmentMeta | DocumentAttachmentMeta[] | null | undefined
    ),
    purchaseOrder: normalizeDocField(
      raw['purchaseOrder'] as DocumentAttachmentMeta | DocumentAttachmentMeta[] | null | undefined
    ),
    sdDocument: normalizeDocField(
      raw['sdDocument'] as DocumentAttachmentMeta | DocumentAttachmentMeta[] | null | undefined
    ),
    testCases: normalizeDocField(
      raw['testCases'] as DocumentAttachmentMeta | DocumentAttachmentMeta[] | null | undefined
    ),
  };

  return { record, migrated: needsMigration };
}

@Injectable({ providedIn: 'root' })
export class ProjectStoreService {
  private readonly db = inject(IndexedDbService);

  private readonly _projects = signal<ProjectRecord[]>([]);
  private readonly _loading = signal<boolean>(true);
  private readonly _error = signal<string | null>(null);
  private readonly _pendingFilterPreset = signal<TrackerFilterPreset | null>(null);

  readonly projects = this._projects.asReadonly();
  readonly loading = this._loading.asReadonly();
  readonly error = this._error.asReadonly();
  readonly pendingFilterPreset = this._pendingFilterPreset.asReadonly();

  readonly dashboardStats = computed<DashboardStats>(() => {
    const list = this._projects();
    let inProgress = 0;
    let completed = 0;
    let onHold = 0;
    let notStarted = 0;
    let cancelled = 0;
    let pendingSdSignOff = 0;
    let pendingUat = 0;
    let totalManDays = 0;
    let inProgressManDays = 0;
    let completedManDays = 0;
    let brdAttachedCount = 0;
    let manDaysDocAttachedCount = 0;
    let poAttachedCount = 0;
    let sdAttachedCount = 0;
    let testCasesAttachedCount = 0;

    for (const p of list) {
      const md = p.manDays ?? 0;
      totalManDays += md;

      switch (p.projectStatus) {
        case 'In Progress':
          inProgress++;
          inProgressManDays += md;
          break;
        case 'Completed':
          completed++;
          completedManDays += md;
          break;
        case 'On Hold':
          onHold++;
          break;
        case 'Not Started':
          notStarted++;
          break;
        case 'Cancelled':
          cancelled++;
          break;
      }

      if (isPendingSdSignOff(p)) pendingSdSignOff++;
      if (isPendingUat(p)) pendingUat++;
      if (p.brdDocument.length > 0) brdAttachedCount++;
      if (p.manDaysBreakdown.length > 0) manDaysDocAttachedCount++;
      if (p.purchaseOrder.length > 0) poAttachedCount++;
      if (p.sdDocument.length > 0) sdAttachedCount++;
      if (p.testCases.length > 0) testCasesAttachedCount++;
    }

    return {
      totalProjects: list.length,
      inProgress,
      completed,
      onHold,
      notStarted,
      cancelled,
      pendingSdSignOff,
      pendingUat,
      totalManDays,
      inProgressManDays,
      completedManDays,
      brdAttachedCount,
      manDaysDocAttachedCount,
      poAttachedCount,
      sdAttachedCount,
      testCasesAttachedCount,
    };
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
      const seededV2 = await this.db.getMeta<boolean>(SEEDED_META_KEY);
      const rawProjects = (await this.db.getAllProjects()) as unknown as Record<string, unknown>[];

      if (!seededV2 && rawProjects.length === 0) {
        const bundle = buildSampleSeedData();
        await this.db.saveProjectsBulk(bundle.projects);
        await this.db.saveDocumentsBulk(bundle.documents);
        await this.db.setMeta(SEEDED_META_KEY, true);
        this._projects.set(sortMostRecentFirst(bundle.projects));
        return;
      }

      const normalized: ProjectRecord[] = [];
      const toPersist: ProjectRecord[] = [];
      for (const raw of rawProjects) {
        const { record, migrated } = normalizeProjectRecord(raw);
        normalized.push(record);
        if (migrated) toPersist.push(record);
      }

      if (toPersist.length > 0) {
        await this.db.saveProjectsBulk(toPersist);
      }
      if (!seededV2) {
        await this.db.setMeta(SEEDED_META_KEY, true);
      }

      this._projects.set(sortMostRecentFirst(normalized));
    } catch (err) {
      console.error('Failed to initialize IndexedDB store', err);
      this._error.set('Could not access local IndexedDB storage.');
    } finally {
      this._loading.set(false);
    }
  }

  setPendingFilterPreset(preset: TrackerFilterPreset | null): void {
    this._pendingFilterPreset.set(preset);
  }

  consumePendingFilterPreset(): TrackerFilterPreset | null {
    const preset = this._pendingFilterPreset();
    this._pendingFilterPreset.set(null);
    return preset;
  }

  getProjectById(id: string): ProjectRecord | undefined {
    return this._projects().find((p) => p.id === id);
  }

  generateNextCode(): string {
    const year = new Date().getFullYear();
    const prefix = `CR-${year}-`;
    let maxNum = 0;

    for (const p of this._projects()) {
      const match = p.code.match(/(\d+)$/);
      if (match) {
        const parsed = parseInt(match[1], 10);
        if (parsed > maxNum) maxNum = parsed;
      }
    }

    return `${prefix}${String(maxNum + 1).padStart(3, '0')}`;
  }

  async createProject(
    formValue: ProjectFormValue,
    stagedFiles?: Partial<Record<DocumentCategory, File[]>>
  ): Promise<ProjectRecord> {
    const now = new Date().toISOString();
    const id = `proj-${crypto.randomUUID()}`;

    const project: ProjectRecord = {
      id,
      code: formValue.code.trim() || this.generateNextCode(),
      name: formValue.name.trim(),
      projectStatus: formValue.projectStatus,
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
      project[category] = metas;
    }

    await this.db.saveProject(project);
    this._projects.update((list) => sortMostRecentFirst([project, ...list]));
    return project;
  }

  async updateProject(
    projectId: string,
    patch: Partial<ProjectRecord>,
    stagedAdds?: Partial<Record<DocumentCategory, File[]>>,
    stagedRemovals?: Partial<Record<DocumentCategory, string[]>>
  ): Promise<ProjectRecord | null> {
    const existing = this.getProjectById(projectId);
    if (!existing) return null;

    const now = new Date().toISOString();
    const updated: ProjectRecord = {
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
        const storedDoc = this.buildStoredDocument(projectId, category, file, now);
        await this.db.saveDocument(storedDoc);
        docs.unshift(this.extractMeta(storedDoc));
      }

      updated[category] = docs;
    }

    await this.db.saveProject(updated);
    this._projects.update((list) => list.map((p) => (p.id === projectId ? updated : p)));
    return updated;
  }

  async deleteProject(projectId: string): Promise<void> {
    await this.db.deleteProject(projectId);
    this._projects.update((list) => list.filter((p) => p.id !== projectId));
  }

  async uploadDocuments(
    projectId: string,
    category: DocumentCategory,
    files: File[]
  ): Promise<DocumentAttachmentMeta[]> {
    if (files.length === 0) return [];
    const updated = await this.updateProject(projectId, {}, { [category]: files });
    return updated ? updated[category] : [];
  }

  async replaceDocument(
    projectId: string,
    category: DocumentCategory,
    oldDocId: string,
    file: File
  ): Promise<DocumentAttachmentMeta | null> {
    const existing = this.getProjectById(projectId);
    if (!existing) return null;

    const now = new Date().toISOString();
    const storedDoc = this.buildStoredDocument(projectId, category, file, now);
    await this.db.saveDocument(storedDoc);
    await this.db.deleteDocument(oldDocId);

    const newMeta = this.extractMeta(storedDoc);
    const updatedDocs = existing[category].map((d) => (d.id === oldDocId ? newMeta : d));
    await this.updateProject(projectId, { [category]: updatedDocs });
    return newMeta;
  }

  async removeDocument(
    projectId: string,
    category: DocumentCategory,
    docId: string
  ): Promise<void> {
    await this.updateProject(projectId, {}, undefined, { [category]: [docId] });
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
      await this.db.saveProjectsBulk(bundle.projects);
      await this.db.saveDocumentsBulk(bundle.documents);
      await this.db.setMeta(SEEDED_META_KEY, true);
      this._projects.set(sortMostRecentFirst(bundle.projects));
    } finally {
      this._loading.set(false);
    }
  }

  private buildStoredDocument(
    projectId: string,
    category: DocumentCategory,
    file: File,
    uploadedAt: string
  ): StoredDocumentRecord {
    return {
      id: `doc-${crypto.randomUUID()}`,
      projectId,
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
