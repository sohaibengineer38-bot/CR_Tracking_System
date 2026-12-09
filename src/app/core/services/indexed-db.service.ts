import { Injectable } from '@angular/core';
import {
  ChangeRequestRecord,
  ProjectBucket,
  StoredDocumentRecord,
} from '../models/project.model';

const DB_NAME = 'cr_tracking_prototype_db';
const DB_VERSION = 2;
const STORE_PROJECT_BUCKETS = 'project_buckets';
const STORE_CRS = 'projects'; // Kept store name for smooth migration of existing local data
const STORE_DOCUMENTS = 'documents';
const STORE_META = 'meta';

interface MetaRecord<T = unknown> {
  key: string;
  value: T;
}

@Injectable({ providedIn: 'root' })
export class IndexedDbService {
  private dbPromise: Promise<IDBDatabase> | null = null;

  private openDb(): Promise<IDBDatabase> {
    if (this.dbPromise) {
      return this.dbPromise;
    }

    this.dbPromise = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, DB_VERSION);

      request.onupgradeneeded = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(STORE_PROJECT_BUCKETS)) {
          db.createObjectStore(STORE_PROJECT_BUCKETS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_CRS)) {
          db.createObjectStore(STORE_CRS, { keyPath: 'id' });
        }
        if (!db.objectStoreNames.contains(STORE_DOCUMENTS)) {
          const docStore = db.createObjectStore(STORE_DOCUMENTS, { keyPath: 'id' });
          docStore.createIndex('by_cr', 'crId', { unique: false });
        } else {
          const tx = request.transaction;
          if (tx) {
            const docStore = tx.objectStore(STORE_DOCUMENTS);
            if (!docStore.indexNames.contains('by_cr')) {
              docStore.createIndex('by_cr', 'crId', { unique: false });
            }
          }
        }
        if (!db.objectStoreNames.contains(STORE_META)) {
          db.createObjectStore(STORE_META, { keyPath: 'key' });
        }
      };

      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error ?? new Error('Failed to open IndexedDB'));
    });

    return this.dbPromise;
  }

  // --- Project Buckets ---

  async getAllProjectBuckets(): Promise<ProjectBucket[]> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECT_BUCKETS, 'readonly');
      const req = tx.objectStore(STORE_PROJECT_BUCKETS).getAll();
      req.onsuccess = () => resolve((req.result as ProjectBucket[]) ?? []);
      req.onerror = () => reject(req.error);
    });
  }

  async saveProjectBucket(bucket: ProjectBucket): Promise<void> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECT_BUCKETS, 'readwrite');
      tx.objectStore(STORE_PROJECT_BUCKETS).put(bucket);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async saveProjectBucketsBulk(buckets: ProjectBucket[]): Promise<void> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_PROJECT_BUCKETS, 'readwrite');
      const store = tx.objectStore(STORE_PROJECT_BUCKETS);
      for (const bucket of buckets) {
        store.put(bucket);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async deleteProjectBucket(projectId: string, crIdsToDelete: string[]): Promise<void> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(
        [STORE_PROJECT_BUCKETS, STORE_CRS, STORE_DOCUMENTS],
        'readwrite'
      );
      tx.objectStore(STORE_PROJECT_BUCKETS).delete(projectId);

      const crStore = tx.objectStore(STORE_CRS);
      const docStore = tx.objectStore(STORE_DOCUMENTS);
      const crSet = new Set(crIdsToDelete);

      for (const crId of crIdsToDelete) {
        crStore.delete(crId);
      }

      if (crSet.size > 0) {
        const cursorReq = docStore.openCursor();
        cursorReq.onsuccess = () => {
          const cursor = cursorReq.result;
          if (cursor) {
            const val = cursor.value as { crId?: string; projectId?: string };
            const ownerId = val.crId ?? val.projectId ?? '';
            if (crSet.has(ownerId)) {
              cursor.delete();
            }
            cursor.continue();
          }
        };
      }

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  // --- Change Requests ---

  async getAllCrs(): Promise<ChangeRequestRecord[]> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_CRS, 'readonly');
      const req = tx.objectStore(STORE_CRS).getAll();
      req.onsuccess = () => resolve((req.result as ChangeRequestRecord[]) ?? []);
      req.onerror = () => reject(req.error);
    });
  }

  async saveCr(cr: ChangeRequestRecord): Promise<void> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_CRS, 'readwrite');
      tx.objectStore(STORE_CRS).put(cr);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async saveCrsBulk(crs: ChangeRequestRecord[]): Promise<void> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_CRS, 'readwrite');
      const store = tx.objectStore(STORE_CRS);
      for (const cr of crs) {
        store.put(cr);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async deleteCr(crId: string): Promise<void> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction([STORE_CRS, STORE_DOCUMENTS], 'readwrite');
      tx.objectStore(STORE_CRS).delete(crId);

      const docStore = tx.objectStore(STORE_DOCUMENTS);
      const cursorReq = docStore.openCursor();
      cursorReq.onsuccess = () => {
        const cursor = cursorReq.result;
        if (cursor) {
          const val = cursor.value as { crId?: string; projectId?: string };
          if (val.crId === crId || val.projectId === crId) {
            cursor.delete();
          }
          cursor.continue();
        }
      };

      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  // --- Documents ---

  async saveDocument(doc: StoredDocumentRecord): Promise<void> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_DOCUMENTS, 'readwrite');
      tx.objectStore(STORE_DOCUMENTS).put(doc);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async saveDocumentsBulk(docs: StoredDocumentRecord[]): Promise<void> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_DOCUMENTS, 'readwrite');
      const store = tx.objectStore(STORE_DOCUMENTS);
      for (const doc of docs) {
        store.put(doc);
      }
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async getDocument(docId: string): Promise<StoredDocumentRecord | undefined> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_DOCUMENTS, 'readonly');
      const req = tx.objectStore(STORE_DOCUMENTS).get(docId);
      req.onsuccess = () => resolve(req.result as StoredDocumentRecord | undefined);
      req.onerror = () => reject(req.error);
    });
  }

  async deleteDocument(docId: string): Promise<void> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_DOCUMENTS, 'readwrite');
      tx.objectStore(STORE_DOCUMENTS).delete(docId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  // --- Meta & Clear ---

  async getMeta<T>(key: string): Promise<T | undefined> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readonly');
      const req = tx.objectStore(STORE_META).get(key);
      req.onsuccess = () => {
        const record = req.result as MetaRecord<T> | undefined;
        resolve(record?.value);
      };
      req.onerror = () => reject(req.error);
    });
  }

  async setMeta<T>(key: string, value: T): Promise<void> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_META, 'readwrite');
      tx.objectStore(STORE_META).put({ key, value });
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }

  async clearAll(): Promise<void> {
    const db = await this.openDb();
    return new Promise((resolve, reject) => {
      const tx = db.transaction(
        [STORE_PROJECT_BUCKETS, STORE_CRS, STORE_DOCUMENTS, STORE_META],
        'readwrite'
      );
      tx.objectStore(STORE_PROJECT_BUCKETS).clear();
      tx.objectStore(STORE_CRS).clear();
      tx.objectStore(STORE_DOCUMENTS).clear();
      tx.objectStore(STORE_META).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  }
}
