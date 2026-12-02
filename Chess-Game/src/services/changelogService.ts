import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  startAfter,
  where,
  type DocumentData,
  type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import type { ChangelogDocument, ChangelogPage } from '../types/changelog';

export const CHANGELOG_PAGE_SIZE = 5;

function asDate(value: ChangelogDocument['releasedAt']): Date {
  return value?.toDate ? value.toDate() : new Date(0);
}

export async function getChangelogsPage(cursor?: QueryDocumentSnapshot<DocumentData>): Promise<ChangelogPage> {
  const constraints = [
    where('published', '==', true),
    orderBy('releasedAt', 'desc'),
    limit(CHANGELOG_PAGE_SIZE),
  ];

  const changelogQuery = cursor
    ? query(collection(db, 'changelogs'), ...constraints.slice(0, 2), startAfter(cursor), constraints[2])
    : query(collection(db, 'changelogs'), ...constraints);
  const snapshot = await getDocs(changelogQuery);

  const items = snapshot.docs.map((document) => {
    const data = document.data() as ChangelogDocument;
    return {
      id: document.id,
      version: data.version,
      title: data.title,
      summary: data.summary,
      changes: Array.isArray(data.changes) ? data.changes : [],
      releasedAt: asDate(data.releasedAt),
    };
  });

  const lastVisible = snapshot.docs.at(-1);
  return {
    items,
    nextCursor: lastVisible ?? null,
    hasMore: snapshot.size === CHANGELOG_PAGE_SIZE,
  };
}
