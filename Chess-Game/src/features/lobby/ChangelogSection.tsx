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
      setCursor(page.nextCursor ?? undefined);
    } catch (loadError) {
      console.error('Failed to load more changelogs:', loadError);
      setError('Unable to load more changelogs.');
    } finally {
      setLoadingMore(false);
    }
  };

  return (
    <section className="mt-4 mb-8 rounded-xl border border-white/10 bg-[#151e30]/95 p-4 shadow-xl shadow-black/20 sm:p-5" aria-labelledby="changelog-heading">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="changelog-heading" className="flex items-center gap-2 text-sm font-bold">
          <History className="h-4 w-4 text-amber-300" /> Changelogs
        </h2>
        <span className="hidden text-[9px] text-slate-400 sm:block">Cập nhật cân bằng &amp; thẻ bài mới nhất</span>
      </div>
      {loading ? (
        <div className="flex items-center gap-2 text-text-muted" role="status"><Loader2 className="w-4 h-4 animate-spin" /> Loading changelogs…</div>
      ) : error && entries.length === 0 ? (
        <Card className="p-5"><p className="text-sm text-danger mb-3">{error}</p><button onClick={() => void loadFirstPage()} className="text-sm text-card-blue hover:underline flex items-center gap-2"><RefreshCw className="w-4 h-4" /> Retry</button></Card>
      ) : entries.length === 0 ? (
        <Card className="p-5 text-sm text-text-muted">No changelogs published yet.</Card>
      ) : (
        <div className="grid gap-3 md:grid-cols-3">
          {entries.map((entry) => (
            <Card key={entry.id} className="border-white/5 bg-[#111a2a] p-3">
              <div className="mb-2 flex flex-wrap items-baseline justify-between gap-2"><span className="rounded-full bg-amber-300/15 px-2 py-1 text-[9px] font-bold text-amber-200">v{entry.version}</span><time className="text-[9px] text-slate-400" dateTime={entry.releasedAt.toISOString()}>{entry.releasedAt.toLocaleDateString()}</time></div>
              <h3 className="text-[11px] font-bold text-slate-100">{entry.title}</h3>
              <p className="mt-1 line-clamp-3 text-[9px] leading-relaxed text-slate-400">{entry.summary}</p>
              <ul className="mt-2 line-clamp-3 list-disc space-y-0.5 pl-3 text-[9px] text-slate-300">{entry.changes.map((change) => <li key={change}>{change}</li>)}</ul>
            </Card>
          ))}
          {error && <p className="text-sm text-danger">{error}</p>}
          {hasMore && <button onClick={() => void loadMore()} disabled={loadingMore} className="mx-auto flex items-center gap-2 px-4 py-2 rounded-lg border border-line bg-surface text-sm hover:bg-surface-raised disabled:opacity-50">{loadingMore && <Loader2 className="w-4 h-4 animate-spin" />}{loadingMore ? 'Loading…' : 'Load more'}</button>}
        </div>
      )}
    </section>
  );
}
