import { DependencyList, useCallback, useEffect, useRef, useState } from 'react';
import { getErrorMessage } from '../utils/formatters';

interface AsyncState<T> {
  data: T | undefined;
  loading: boolean;
  error: string | null;
  reload: () => void;
}

/**
 * Runs `load` when `deps` change and tracks loading / error state.
 * Responses from superseded runs are ignored, so fast typing in a search box
 * can never show results for an older query.
 */
export function useAsync<T>(load: () => Promise<T>, deps: DependencyList): AsyncState<T> {
  const [data, setData] = useState<T>();
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const runId = useRef(0);

  // eslint-disable-next-line react-hooks/exhaustive-deps
  const stableLoad = useCallback(load, deps);

  useEffect(() => {
    const id = ++runId.current;
    setLoading(true);
    setError(null);
    stableLoad()
      .then((result) => {
        if (id === runId.current) setData(result);
      })
      .catch((err) => {
        if (id === runId.current) setError(getErrorMessage(err));
      })
      .finally(() => {
        if (id === runId.current) setLoading(false);
      });
  }, [stableLoad, tick]);

  const reload = useCallback(() => setTick((t) => t + 1), []);
  return { data, loading, error, reload };
}
