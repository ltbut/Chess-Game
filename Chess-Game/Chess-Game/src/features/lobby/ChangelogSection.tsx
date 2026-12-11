import { useCallback, useEffect, useRef, useState } from 'react';
import { History, Loader2, RefreshCw } from 'lucide-react';
import type { DocumentData, QueryDocumentSnapshot } from 'firebase/firestore';
import { Card } from '../../components/ui/Card';
import { getChangelogsPage } from '../../services/changelogService';
import type { ChangelogEntry } from '../../types/changelog';

export function ChangelogSection() {
  const [entries, setEntries] = useState<ChangelogEntry[]>([]);
  const [cursor, setCursor] = useState<QueryDocumentSnapshot<DocumentData> | undefined>();
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const isInitialLoad = useRef(true);

  const loadFirstPage = useCallback(async () => {
    setError(null);
    try {
      const page = await getChangelogsPage();
      setEntries(page.items);
      setHasMore(page.hasMore);
      setCursor(page.nextCursor ?? undefined);
    } catch (loadError) {
      console.error('Failed to load changelogs:', loadError);
      setError('Unable to load changelogs right now.');
    } finally {
      setLoading(false);
    }
  }, []);

  // The initial request synchronizes this component with Firestore.
  useEffect(() => {
    if (isInitialLoad.current) {
      isInitialLoad.current = false;
      loadFirstPage();
    }
  }, [loadFirstPage]);

  const loadMore = async () => {
    if (loadingMore || !hasMore || !cursor) return;
    setLoadingMore(true);
    setError(null);
    try {
      const page = await getChangelogsPage(cursor);
      setEntries((current) => [...current, ...page.items]);
      setHasMore(page.hasMore);
      setCursor(undefined);
    } catch (loadError) {
      console.error('Failed to load more changelogs:', loadError);
      setError('Unable to load more changelogs.');
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <section className="mb-8" aria-labelledby="changelog-heading">
      <h2 id="changelog-heading" className="text-lg font-semibold mb-4 flex items-center gap-2">
        <History className="w-5 h-5 text-card-purple" />
        Changelogs
      </h2>
      {loading ? (
        <div className="flex items-center gap-2 text-text-muted" role="status">
          <Loader2 className="w-4 h-4 animate-spin" /> Loading changelogs…
        </div>
      ) : error && entries.length === 0 ? (
        <Card className="p-5">
          <p className="text-sm text-danger mb-3">{error}</p>
          <button onClick={() => void loadFirstPage()} className="text-sm text-card-blue hover:underline flex items-center gap-2">
            <RefreshCw className="w-4 h-4" /> Retry
          </button>
        </Card>
      ) : entries.length === 0 ? (
        <Card className="p-5 text-sm text-text-muted">No changelogs published yet.</Card>
      ) : (
        <div className="space-y-3">
          {entries.map((entry) => (
            <Card key={entry.id} className="p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-2">
                <h3 className="font-semibold">v{entry.version} · {entry.title}</h3>
                <time className="text-xs text-text-muted" dateTime={entry.releasedAt.toISOString()}>
                  {entry.releasedAt.toLocaleDateString()}
                </time>
              </div>
              <p className="text-sm text-text-muted mb-3">{entry.summary}</p>
              <ul className="list-disc list-inside space-y-1 text-sm text-text">
                {entry.changes.map((change) => <li key={change}>{change}</li>)}
              </ul>
            </Card>
          ))}
          {error && <p className="text-sm text-danger">{error}</p>}
          {hasMore && (
            <button
              onClick={() => void loadMore()}
              disabled={loadingMore}
              className="mx-auto flex items-center gap-2 px-4 py-2 rounded-lg border border-line bg-surface text-sm hover:bg-surface-raised disabled:opacity-50"
            >
              {loadingMore && <Loader2 className="w-4 h-4 animate-spin" />}
              {loadingMore ? 'Loading…' : 'Load more'}
            </button>
          )}
        </div>
      )}
    </section>
  );
}
