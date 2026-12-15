"use client";

// Tiny data-fetching hook for client pages.
//
// Loading is DERIVED (the stored snapshot is tagged with the request it belongs to),
// so state is only ever set from async callbacks — never synchronously inside an
// effect. That keeps the React Compiler-era `set-state-in-effect` rule satisfied and
// avoids the cascading re-render the rule exists to prevent.
import { useCallback, useEffect, useState } from "react";

interface Snapshot<T> {
  /** Identifies which request produced this snapshot (`url::version`). */
  key: string;
  data: T | null;
  error: string | null;
}

export interface ApiState<T> {
  data: T | null;
  error: string | null;
  loading: boolean;
  reload: () => void;
}

export function useApi<T>(url: string | null, options: { keepPreviousData?: boolean } = {}): ApiState<T> {
  const keepPrevious = options.keepPreviousData ?? true;
  const [snapshot, setSnapshot] = useState<Snapshot<T> | null>(null);
  const [version, setVersion] = useState(0);
  const key = url === null ? null : `${url}::${version}`;

  useEffect(() => {
    if (url === null || key === null) return;
    let cancelled = false;

    fetch(url)
      .then(async (res) => {
        const json: unknown = await res.json().catch(() => null);
        if (cancelled) return;
        if (!res.ok) {
          const message =
            (json as { error?: string } | null)?.error ?? `Request failed (${res.status})`;
          setSnapshot({ key, data: null, error: message });
          return;
        }
        setSnapshot({ key, data: json as T, error: null });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setSnapshot({ key, data: null, error: error instanceof Error ? error.message : "Network error" });
      });

    return () => {
      cancelled = true;
    };
  }, [url, key]);

  const reload = useCallback(() => setVersion((v) => v + 1), []);

  const current = snapshot !== null && snapshot.key === key ? snapshot : null;
  const data = current?.data ?? (keepPrevious ? (snapshot?.data ?? null) : null);

  return {
    data,
    error: current?.error ?? null,
    loading: key !== null && current === null,
    reload,
  };
}
