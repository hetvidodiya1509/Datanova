import { useEffect, useState } from 'react';
import { aiApi } from './api';

// Session-level cache + in-flight de-duplication.
// The Gemini free tier is rate limited, so the same facts should never be
// sent twice: switching tabs, re-renders and React StrictMode's double
// effect all reuse one request / one answer.
const cache = new Map();
const inflight = new Map();

function fetchOnce(key, kind, facts) {
  if (cache.has(key)) return Promise.resolve(cache.get(key));
  if (inflight.has(key)) return inflight.get(key);
  const p = aiApi.generate({ kind, facts })
    .then(({ result }) => { cache.set(key, result); return result; })
    .finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

/**
 * useAi(kind, facts)
 *  - facts === null  -> idle (nothing to send yet)
 *  - returns { status: 'idle' | 'loading' | 'done' | 'error', data }
 * Callers keep their existing rule-based text and only swap in `data` when
 * status === 'done', so a rate limit, missing key or offline server just
 * leaves the original text in place.
 */
export function useAi(kind, facts) {
  const key = facts ? kind + '|' + JSON.stringify(facts) : null;
  const [state, setState] = useState(() => {
    if (!key) return { status: 'idle', data: null };
    return cache.has(key) ? { status: 'done', data: cache.get(key) } : { status: 'loading', data: null };
  });

  useEffect(() => {
    if (!key) { setState({ status: 'idle', data: null }); return undefined; }
    if (cache.has(key)) { setState({ status: 'done', data: cache.get(key) }); return undefined; }

    let cancelled = false;
    setState({ status: 'loading', data: null });
    fetchOnce(key, kind, facts)
      .then((data) => { if (!cancelled) setState({ status: 'done', data }); })
      .catch(() => { if (!cancelled) setState({ status: 'error', data: null }); });
    return () => { cancelled = true; };
    // `key` fully encodes kind + facts, so it is the only dependency needed.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);

  return state;
}
