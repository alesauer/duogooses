import { useCallback, useEffect, useRef, useState } from 'react';
import { ApiError } from '@/api/client';
import type { SaveStatus } from './studioTypes';

interface UseAutosaveOptions<T> {
  value: T;
  dirty: boolean;
  delayMs?: number;
  onSave: (val: T, options?: { force?: boolean }) => Promise<void>;
}

export function useAutosave<T>({
  value,
  dirty,
  delayMs = 1500,
  onSave,
}: UseAutosaveOptions<T>) {
  const [status, setStatus] = useState<SaveStatus>('idle');
  const [lastSavedAt, setLastSavedAt] = useState<Date | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const timerRef = useRef<number | null>(null);
  const latestRef = useRef(value);
  const dirtyRef = useRef(dirty);

  latestRef.current = value;
  dirtyRef.current = dirty;

  const flush = useCallback(
    async (options?: { force?: boolean }): Promise<boolean> => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      if (!dirtyRef.current && !options?.force) return true;

      if (typeof navigator !== 'undefined' && navigator.onLine === false) {
        setStatus('reconnecting');
        setErrorMsg('Conexão interrompida. Alterações mantidas localmente.');
        return false;
      }

      setStatus('saving');
      setErrorMsg(null);
      try {
        await onSave(latestRef.current, options);
        setStatus('saved');
        setLastSavedAt(new Date());
        return true;
      } catch (err) {
        if (err instanceof ApiError && err.status === 409) {
          setStatus('conflict');
          setErrorMsg(err.message);
          return false;
        }
        if (
          (typeof navigator !== 'undefined' && navigator.onLine === false) ||
          err instanceof TypeError
        ) {
          setStatus('reconnecting');
          setErrorMsg('Conexão perdida. Tentando reconectar...');
          return false;
        }
        setStatus('error');
        setErrorMsg(err instanceof Error ? err.message : 'Erro ao salvar alterações.');
        return false;
      }
    },
    [onSave],
  );

  // Debounced autosave when dirty
  useEffect(() => {
    if (!dirty) return;
    if (status !== 'conflict') {
      setStatus((prev) => (prev === 'reconnecting' ? 'reconnecting' : 'dirty'));
    }
    if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    timerRef.current = window.setTimeout(() => {
      void flush();
    }, delayMs);
    return () => {
      if (timerRef.current !== null) window.clearTimeout(timerRef.current);
    };
  }, [value, dirty, delayMs, flush, status]);

  // Automatic retry when connection returns
  useEffect(() => {
    const onOnline = () => {
      if (dirtyRef.current) {
        void flush();
      }
    };
    const onOffline = () => {
      if (dirtyRef.current) {
        setStatus('reconnecting');
        setErrorMsg('Sem conexão. Alterações salvas localmente no dispositivo.');
      }
    };
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, [flush]);

  // Warn before closing tab with unsaved changes
  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirtyRef.current || status === 'saving' || status === 'reconnecting') {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [status]);

  return { status, lastSavedAt, errorMsg, flush, setStatus };
}
