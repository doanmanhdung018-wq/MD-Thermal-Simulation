import type { IcepakProject } from '../types/icepak';

const DB_NAME = 'icepak_web_user_lessons_v1';
const DB_VERSION = 1;
const STORE_NAME = 'user_lessons';

export interface UserLessonRecord {
  id: string; // Always prefixed with 'user_lesson_'
  title: string;
  project: IcepakProject;
  allowCloudEdit: boolean;
  createdAt: string;
  updatedAt: string;
}

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function listUserLessons(): Promise<UserLessonRecord[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.getAll();
    req.onsuccess = () => {
      const rows = (req.result as UserLessonRecord[]) || [];
      rows.sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
      resolve(rows);
    };
    req.onerror = () => reject(req.error);
  });
}

export async function getUserLesson(id: string): Promise<UserLessonRecord | null> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const store = tx.objectStore(STORE_NAME);
    const req = store.get(id);
    req.onsuccess = () => {
      const rec = (req.result as UserLessonRecord | undefined) ?? null;
      if (!rec) {
        resolve(null);
        return;
      }
      // Rule: When opening a user lesson, Cloud edit mode always defaults to locked (false)
      resolve({ ...rec, allowCloudEdit: false });
    };
    req.onerror = () => reject(req.error);
  });
}

export async function saveUserLesson(
  title: string,
  project: IcepakProject,
  allowCloudEdit = false,
): Promise<UserLessonRecord> {
  const now = new Date().toISOString();
  const id = `user_lesson_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const clonedProject: IcepakProject = JSON.parse(JSON.stringify(project));
  clonedProject.projectName = title;
  const record: UserLessonRecord = {
    id,
    title,
    project: clonedProject,
    allowCloudEdit,
    createdAt: now,
    updatedAt: now,
  };
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const store = tx.objectStore(STORE_NAME);
    const req = store.put(record);
    req.onsuccess = () => resolve(record);
    req.onerror = () => reject(req.error);
  });
}

export async function updateUserLesson(
  id: string,
  project: IcepakProject,
  allowCloudEdit?: boolean,
): Promise<UserLessonRecord | null> {
  const db = await openDB();
  const existing = await new Promise<UserLessonRecord | null>((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(id);
    req.onsuccess = () => resolve((req.result as UserLessonRecord | undefined) ?? null);
    req.onerror = () => reject(req.error);
  });
  if (!existing) return null;

  const clonedProject: IcepakProject = JSON.parse(JSON.stringify(project));
  const updated: UserLessonRecord = {
    ...existing,
    project: clonedProject,
    allowCloudEdit: allowCloudEdit ?? existing.allowCloudEdit,
    updatedAt: new Date().toISOString(),
  };

  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const req = tx.objectStore(STORE_NAME).put(updated);
    req.onsuccess = () => resolve(updated);
    req.onerror = () => reject(req.error);
  });
}

export async function deleteUserLesson(id: string): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    const req = tx.objectStore(STORE_NAME).delete(id);
    req.onsuccess = () => resolve();
    req.onerror = () => reject(req.error);
  });
}
