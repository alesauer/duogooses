import { useCallback, useEffect, useRef, useState } from 'react';
import type { SaveStatus } from './studioTypes';

interface UseAutosaveOptions<T> {
  value: T;
  dirty: boolean;
  delayMs?: number;
  onSave: (val: T) => Promise<void>;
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

  const flush = useCallback(async () => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    if (!dirtyRef.current) return;
    setStatus('saving');
    setErrorMsg(null);
    try {
      await onSave(latestRef.current);
      setStatus('saved');
      setLastSavedAt(new Date());
    } catch (err) {
      setStatus('error');
      setErrorMsg(err instanceof Error ? err.message : 'Erro ao salvar alterações.');
    }
  }, [onSave]);

  useEffect(() => {
    if (!dirty) {
      setStatus((prev) => (prev === 'dirty' ? 'idle' : prev));
      return;
    }
    setStatus('dirty');
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
    }
    timerRef.current = window.setTimeout(() => {
      void flush();
    }, delayMs);

    return () => {
      if (timerRef.current !== null) {
        window.clearTimeout(timerRef.current);
        timerRef.current = null;
      }
    };
  }, [value, dirty, delayMs, flush]);

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirtyRef.current) {
        e.preventDefault();
        e.returnValue = '';
      }
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, []);

  return { status, lastSavedAt, errorMsg, flush, setStatus };
}
