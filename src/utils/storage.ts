import type { ProcessRowResult } from '../types';

export interface StoredBatchSnapshot {
  jobId: string | null;
  fileName: string;
  status: 'PREPARING' | 'RUNNING' | 'PAUSED' | 'COMPLETED' | 'IDLE';
  results: ProcessRowResult[];
  updatedAt: string;
}

const DB_NAME = 'jurislote_storage_v1';
const STORE_NAME = 'batches';
const ACTIVE_KEY = 'active_batch';

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB indisponível.'));
      return;
    }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error ?? new Error('Erro ao abrir IndexedDB.'));
  });
}

export async function saveBatchSnapshot(snapshot: StoredBatchSnapshot): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put(snapshot, ACTIVE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Erro ao gravar IndexedDB.'));
    });
    db.close();
  } catch {
    // Best effort: ignore quota/private-mode errors
  }
}

export async function loadBatchSnapshot(): Promise<StoredBatchSnapshot | null> {
  try {
    const db = await openDb();
    const data = await new Promise<StoredBatchSnapshot | null>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(ACTIVE_KEY);
      req.onsuccess = () => resolve((req.result as StoredBatchSnapshot | undefined) ?? null);
      req.onerror = () => reject(req.error ?? new Error('Erro ao ler IndexedDB.'));
    });
    db.close();
    return data;
  } catch {
    return null;
  }
}

export async function clearBatchSnapshot(): Promise<void> {
  try {
    const db = await openDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.delete(ACTIVE_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error ?? new Error('Erro ao limpar IndexedDB.'));
    });
    db.close();
  } catch {
    // ignore
  }
}
