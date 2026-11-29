import { create } from 'zustand';
import { offlineStorage } from '@/adapters/storage';
import { api } from '@/api/endpoints';
import type { OfflineLessonBundle, QueuedOfflineEvent, SyncBatchResponse } from '@/api/types';

interface OfflineState {
  downloadedLessons: OfflineLessonBundle[];
  queuedEvents: QueuedOfflineEvent[];
  isSyncing: boolean;
  lastSyncSummary: SyncBatchResponse['summary'] | null;
  hydrateForUser: (userId: string) => Promise<void>;
  downloadLesson: (userId: string, lessonId: string) => Promise<OfflineLessonBundle>;
  removeDownload: (userId: string, lessonId: string) => Promise<void>;
  enqueueAttempt: (
    userId: string,
    payload: {
      activity_version_id: string;
      lesson_session_id?: string;
      submitted_answer: Record<string, unknown>;
      response_time_ms: number;
    },
  ) => Promise<QueuedOfflineEvent>;
  syncNow: (userId: string) => Promise<SyncBatchResponse | null>;
  resetMemory: () => void;
}

export const useOfflineStore = create<OfflineState>((set, get) => ({
  downloadedLessons: [],
  queuedEvents: [],
  isSyncing: false,
  lastSyncSummary: null,

  hydrateForUser: async (userId) => {
    const [bundles, events] = await Promise.all([
      offlineStorage.listLessonBundles(userId),
      offlineStorage.listQueuedEvents(userId),
    ]);
    set({ downloadedLessons: bundles, queuedEvents: events });
  },

  downloadLesson: async (userId, lessonId) => {
    const bundle = await api.downloadOfflineBundle(lessonId);
    await offlineStorage.saveLessonBundle(userId, bundle);
    const updated = await offlineStorage.listLessonBundles(userId);
    set({ downloadedLessons: updated });
    return bundle;
  },

  removeDownload: async (userId, lessonId) => {
    await offlineStorage.removeLessonBundle(userId, lessonId);
    const updated = await offlineStorage.listLessonBundles(userId);
    set({ downloadedLessons: updated });
  },

  enqueueAttempt: async (userId, payload) => {
    const event: QueuedOfflineEvent = {
      client_event_id: `off-${crypto.randomUUID()}`,
      user_id: userId,
      event_type: 'attempt',
      activity_version_id: payload.activity_version_id,
      lesson_session_id: payload.lesson_session_id,
      submitted_answer: payload.submitted_answer,
      response_time_ms: payload.response_time_ms,
      created_at: new Date().toISOString(),
    };
    await offlineStorage.enqueueSyncEvent(event);
    const events = await offlineStorage.listQueuedEvents(userId);
    set({ queuedEvents: events });
    return event;
  },

  syncNow: async (userId) => {
    if (get().isSyncing) return null;
    const pending = await offlineStorage.listQueuedEvents(userId);
    if (pending.length === 0) return null;

    set({ isSyncing: true });
    try {
      const res = await api.syncOfflineBatch(
        pending.map((ev) => ({
          client_event_id: ev.client_event_id,
          event_type: ev.event_type,
          activity_version_id: ev.activity_version_id,
          lesson_session_id: ev.lesson_session_id,
          submitted_answer: ev.submitted_answer,
          response_time_ms: ev.response_time_ms,
        })),
      );
      const processedIds = res.results
        .filter((r) => r.status !== 'rejected')
        .map((r) => r.client_event_id);
      if (processedIds.length > 0) {
        await offlineStorage.removeQueuedEvents(processedIds);
      }
      const remaining = await offlineStorage.listQueuedEvents(userId);
      set({ queuedEvents: remaining, lastSyncSummary: res.summary });
      return res;
    } finally {
      set({ isSyncing: false });
    }
  },

  resetMemory: () => set({ downloadedLessons: [], queuedEvents: [], lastSyncSummary: null }),
}));
