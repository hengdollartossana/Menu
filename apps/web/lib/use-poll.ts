import { useCallback, useEffect, useRef, useState } from 'react';

/** Loads now, every `seconds` while the tab is visible, and when the tab comes back. 0 stops the timer. */
export function usePoll<T>(load: () => Promise<T>, seconds: number) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<unknown>(null);
  const latest = useRef(0);

  const refresh = useCallback(async () => {
    const run = ++latest.current;
    try {
      const next = await load();
      if (run !== latest.current) return; // A newer request is on its way.
      setData(next);
      setError(null);
    } catch (e) {
      if (run === latest.current) setError(e);
    }
  }, [load]);

  useEffect(() => {
    void refresh();
    return () => void latest.current++;
  }, [refresh]);

  useEffect(() => {
    if (!seconds) return;
    const tick = () => document.visibilityState === 'visible' && void refresh();
    const timer = setInterval(tick, seconds * 1000);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [refresh, seconds]);

  return { data, error, refresh, setData };
}
