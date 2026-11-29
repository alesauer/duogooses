import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { OfflineLessonBundle, QueuedOfflineEvent } from '@/api/types';

/**
 * Storage adapter decoupled from browser globals so a future Capacitor plugin
 * can swap the persistence layer without changing any domain or UI component.
 * Every record is strictly scoped by `user_id` and wiped on logout (RNF-051).
 */

interface OfflineDBSchema extends DBSchema {
  downloaded_lessons: {
    key: string; // `${userId}:${lessonId}`
    value: {
      storage_key: string;
      user_id: string;
      lesson_id: string;
      bundle: OfflineLessonBundle;
    };
    indexes: { 'by-user': string };
  };
  sync_queue: {
    key: string; // client_event_id
    value: QueuedOfflineEvent;
    indexes: { 'by-user': string };
  };
}

const DB_NAME = 'duogooses_offline_v1';
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<OfflineDBSchema>> | null = null;

function hasIndexedDB(): boolean {
  return typeof indexedDB !== 'undefined';
}

async function getDb(): Promise<IDBPDatabase<OfflineDBSchema> | null> {
  if (!hasIndexedDB()) return null;
  if (!dbPromise) {
    dbPromise = openDB<OfflineDBSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('downloaded_lessons')) {
          const store = db.createObjectStore('downloaded_lessons', { keyPath: 'storage_key' });
          store.createIndex('by-user', 'user_id');
        }
        if (!db.objectStoreNames.contains('sync_queue')) {
          const qStore = db.createObjectStore('sync_queue', { keyPath: 'client_event_id' });
          qStore.createIndex('by-user', 'user_id');
        }
      },
    });
  }
  return dbPromise;
}

export const offlineStorage = {
  async saveLessonBundle(userId: string, bundle: OfflineLessonBundle): Promise<void> {
    const db = await getDb();
    if (!db) return;
    await db.put('downloaded_lessons', {
      storage_key: `${userId}:${bundle.lesson.id}`,
      user_id: userId,
      lesson_id: bundle.lesson.id,
      bundle,
    });
  },

  async removeLessonBundle(userId: string, lessonId: string): Promise<void> {
    const db = await getDb();
    if (!db) return;
    await db.delete('downloaded_lessons', `${userId}:${lessonId}`);
  },

  async getLessonBundle(userId: string, lessonId: string): Promise<OfflineLessonBundle | null> {
    const db = await getDb();
    if (!db) return null;
    const rec = await db.get('downloaded_lessons', `${userId}:${lessonId}`);
    return rec ? rec.bundle : null;
  },

  async listLessonBundles(userId: string): Promise<OfflineLessonBundle[]> {
    const db = await getDb();
    if (!db) return [];
    const rows = await db.getAllFromIndex('downloaded_lessons', 'by-user', userId);
    return rows.map((r) => r.bundle);
  },

  async enqueueSyncEvent(event: QueuedOfflineEvent): Promise<void> {
    const db = await getDb();
    if (!db) return;
    await db.put('sync_queue', event);
  },

  async listQueuedEvents(userId: string): Promise<QueuedOfflineEvent[]> {
    const db = await getDb();
    if (!db) return [];
    const rows = await db.getAllFromIndex('sync_queue', 'by-user', userId);
    return rows.sort((a, b) => a.created_at.localeCompare(b.created_at));
  },

  async removeQueuedEvents(eventIds: string[]): Promise<void> {
    const db = await getDb();
    if (!db) return;
    const tx = db.transaction('sync_queue', 'readwrite');
    await Promise.all(eventIds.map((id) => tx.store.delete(id)));
    await tx.done;
  },

  /** Critical Case #6 / RNF-051: Purge all private local data on logout. */
  async clearUserOfflineData(userId: string): Promise<void> {
    const db = await getDb();
    if (!db) return;
    const tx = db.transaction(['downloaded_lessons', 'sync_queue'], 'readwrite');
    const lessonKeys = await tx.objectStore('downloaded_lessons').index('by-user').getAllKeys(userId);
    const eventKeys = await tx.objectStore('sync_queue').index('by-user').getAllKeys(userId);
    await Promise.all([
      ...lessonKeys.map((k) => tx.objectStore('downloaded_lessons').delete(k)),
      ...eventKeys.map((k) => tx.objectStore('sync_queue').delete(k)),
    ]);
    await tx.done;
  },

  async clearAllOfflineData(): Promise<void> {
    const db = await getDb();
    if (!db) return;
    const tx = db.transaction(['downloaded_lessons', 'sync_queue'], 'readwrite');
    await Promise.all([tx.objectStore('downloaded_lessons').clear(), tx.objectStore('sync_queue').clear()]);
    await tx.done;
  },
};
