import { openDB, type IDBPDatabase } from 'idb';
import type { LessonDraft } from './LessonEditorPane';

const DB_NAME = 'duogooses_studio_drafts';
const STORE_NAME = 'unsynced_lesson_drafts';

export interface LocalLessonDraftRecord {
  lessonId: string;
  draft: LessonDraft;
  baseUpdatedAt: string | null;
  savedLocallyAt: string;
}

let dbPromise: Promise<IDBPDatabase> | null = null;

function getDb(): Promise<IDBPDatabase> | null {
  if (typeof indexedDB === 'undefined') return null;
  if (!dbPromise) {
    dbPromise = openDB(DB_NAME, 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'lessonId' });
        }
      },
    });
  }
  return dbPromise;
}

export async function saveLocalLessonDraft(
  lessonId: string,
  draft: LessonDraft,
  baseUpdatedAt: string | null,
): Promise<void> {
  try {
    const db = await getDb();
    if (!db) return;
    const record: LocalLessonDraftRecord = {
      lessonId,
      draft,
      baseUpdatedAt,
      savedLocallyAt: new Date().toISOString(),
    };
    await db.put(STORE_NAME, record);
  } catch {
    // IndexedDB unavailable in private/test environments; ignore safely
  }
}

export async function loadLocalLessonDraft(
  lessonId: string,
): Promise<LocalLessonDraftRecord | null> {
  try {
    const db = await getDb();
    if (!db) return null;
    const rec = (await db.get(STORE_NAME, lessonId)) as LocalLessonDraftRecord | undefined;
    return rec ?? null;
  } catch {
    return null;
  }
}

export async function clearLocalLessonDraft(lessonId: string): Promise<void> {
  try {
    const db = await getDb();
    if (!db) return;
    await db.delete(STORE_NAME, lessonId);
  } catch {
    // ignore
  }
}
