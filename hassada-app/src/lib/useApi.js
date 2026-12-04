// Loads data when a screen opens (and each time it comes back into view).
import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { api } from './api';

export function useApi(path) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  const reload = useCallback(async () => {
    if (!path) return;
    setLoading(true);
    try { setData(await api(path)); setError(null); } catch (e) { setError(e); }
    setLoading(false);
  }, [path]);

  useFocusEffect(useCallback(() => { reload(); }, [reload]));
  return { data, error, loading, reload, setData };
}
