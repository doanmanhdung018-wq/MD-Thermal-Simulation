import { IcepakProject } from '../types/icepak';
import { validateIcepakProject } from './projectFile';

const DB_NAME = 'icepak_web_cloud_cache_v1';
const STORE_NAME = 'tutorial_results';

function openCloudDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveTutorialSnapshot(
  presetId: string,
  project: IcepakProject,
): Promise<{ savedLocally: boolean; savedRemote: boolean }> {
  // Built-in lessons (default / tut02..tut25) are strictly read-only on Cloud
  if (presetId === 'default' || /^tut\d+$/.test(presetId)) {
    return { savedLocally: false, savedRemote: false };
  }
  let savedLocally = false;
  let savedRemote = false;

  if (typeof indexedDB !== 'undefined') {
    try {
      const db = await openCloudDb();
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readwrite');
        tx.objectStore(STORE_NAME).put(
          { ...project, updatedAt: new Date().toISOString() },
          presetId,
        );
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      savedLocally = true;
    } catch {
      // ignore IndexedDB errors
    }
  }

  // Optional Netlify/Cloud endpoint sync when deployed
  if (typeof fetch !== 'undefined' && typeof window !== 'undefined') {
    try {
      const isLocal =
        window.location.hostname === 'localhost' ||
        window.location.hostname === '127.0.0.1';
      if (!isLocal) {
        const res = await fetch(
          `/.netlify/functions/cloud-tutorials?id=${encodeURIComponent(presetId)}`,
          {
            method: 'PUT',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(project),
          },
        );
        savedRemote = res.ok;
      }
    } catch {
      // fallback to local cloud cache
    }
  }

  return { savedLocally, savedRemote };
}

export async function loadTutorialSnapshot(
  presetId: string,
): Promise<{ project: IcepakProject; source: 'user-cloud' | 'remote-cloud' | 'precomputed' } | null> {
  // 1. User's saved run in IndexedDB
  if (typeof indexedDB !== 'undefined') {
    try {
      const db = await openCloudDb();
      const raw = await new Promise<unknown>((resolve, reject) => {
        const tx = db.transaction(STORE_NAME, 'readonly');
        const req = tx.objectStore(STORE_NAME).get(presetId);
        req.onsuccess = () => resolve(req.result ?? null);
        req.onerror = () => reject(req.error);
      });
      if (raw) {
        return { project: validateIcepakProject(raw), source: 'user-cloud' };
      }
    } catch {
      // continue to remote / precomputed
    }
  }

  // 2. Remote Netlify cloud endpoint (if deployed)
  if (typeof fetch !== 'undefined' && typeof window !== 'undefined') {
    const isLocal =
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1';
    if (!isLocal) {
      try {
        const res = await fetch(
          `/.netlify/functions/cloud-tutorials?id=${encodeURIComponent(presetId)}`,
        );
        if (res.ok) {
          const raw = await res.json();
          return { project: validateIcepakProject(raw), source: 'remote-cloud' };
        }
      } catch {
        // continue to precomputed
      }
    }
  }

  // 3. Pre-solved static cloud bundle in /precomputed-tutorials/<presetId>.json
  if (typeof fetch !== 'undefined') {
    try {
      const res = await fetch(`./precomputed-tutorials/${encodeURIComponent(presetId)}.json`);
      if (res.ok) {
        const raw = await res.json();
        return { project: validateIcepakProject(raw), source: 'precomputed' };
      }
    } catch {
      // no precomputed file
    }
  }

  return null;
}

export async function clearTutorialSnapshot(presetId: string): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  try {
    const db = await openCloudDb();
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(presetId);
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
    });
  } catch {
    // ignore
  }
}
