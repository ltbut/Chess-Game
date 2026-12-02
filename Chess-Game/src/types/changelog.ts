import type { DocumentData, QueryDocumentSnapshot, Timestamp } from 'firebase/firestore';

export interface ChangelogDocument {
  version: string;
  title: string;
  summary: string;
  changes: string[];
  releasedAt: Timestamp;
  published: boolean;
}

export interface ChangelogEntry {
  id: string;
  version: string;
  title: string;
  summary: string;
  changes: string[];
  releasedAt: Date;
}

export interface ChangelogPage {
  items: ChangelogEntry[];
  nextCursor: QueryDocumentSnapshot<DocumentData> | null;
  hasMore: boolean;
}
