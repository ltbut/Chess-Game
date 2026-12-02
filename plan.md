# Plan: Firestore-backed lobby changelogs

## Context

Lobby currently ends after the user statistics section and has no release-history area. Add a changelog section at the bottom of the lobby that reads release notes from Firestore, shows the five newest entries first, and fetches older entries when the user selects **Load more**. The initial content should include version **0.1**, summarizing the first release and the six card additions.

## Recommended design

### 1. Define the Firestore document contract

Use a top-level `changelogs` collection with one document per release:

- `version: string` — e.g. `0.1`
- `title: string`
- `summary: string`
- `changes: string[]` — user-facing bullet points
- `releasedAt: Timestamp` — canonical ordering field
- `createdAt: Timestamp` — optional audit field
- `published: boolean` — only published entries appear in the lobby

Order by `releasedAt` descending. Use a Firestore document snapshot cursor (`startAfter(lastVisible)`) rather than page numbers so new releases can be published without shifting already-loaded pages. Use a page size of five.

### 2. Add typed changelog data access

Create `src/types/changelog.ts` with the document/domain types and a conversion helper that maps Firestore timestamps to the app-facing type. Create `src/services/changelogService.ts` following the existing service style:

- `getChangelogsPage(cursor?)` queries `collection(db, 'changelogs')`, filters `published == true`, orders by `releasedAt desc`, limits to five, and returns `{ items, nextCursor, hasMore }`.
- Keep Firestore-specific `DocumentSnapshot` handling inside the service; the UI should only receive a cursor token/type and typed entries.
- Convert malformed/missing fields defensively and propagate query errors for the screen to display.

Reuse the existing Firestore singleton exported as `db` from `src/lib/firebase.ts`; do not initialize a second Firebase app.

### 3. Build the lobby changelog section

Add a focused component, preferably `src/features/lobby/ChangelogSection.tsx`, and render it after the stats section in `src/features/lobby/LobbyScreen.tsx`.

Component behavior:

- On mount, load the first page of five entries.
- Render newest first with version, title, release date, summary, and change bullets.
- Show a loading state for the initial request and a separate loading state while loading more.
- Show an inline error state with a retry action; preserve already loaded entries if a subsequent page fails.
- Show an empty state when no published changelogs exist.
- Render **Load more** only when `hasMore` is true; disable it while fetching and append the next page without replacing existing entries.
- Guard against stale/unmounted async updates and prevent duplicate requests.
- Match the existing dark lobby visual language using `Card`, spacing, borders, muted text, and accessible button labels. Use a stable document id/version key for list rendering.

### 4. Secure the Firestore collection

Update `firestore.rules`:

- Allow unauthenticated or authenticated read access according to the product decision; because the changelog is displayed only on the protected lobby, the default recommendation is `request.auth != null`.
- Allow only published documents to be read from the client.
- Do not allow client writes. Changelogs are release content and must be seeded/managed by an administrator through the Firebase Console or a separately authorized server/Admin SDK process.
- Keep existing `users` rules unchanged.

Add the required composite index for `published` + `releasedAt desc` only if Firebase requests it after deployment/query execution; record the index in `firestore.indexes.json` if the repository uses that file.

### 5. Seed version 0.1 release content

Create a one-time seed artifact, preferably `docs/changelogs/0.1.json` (or an explicitly documented Firebase Console import payload), and document the import procedure. Do not add a public client-side seeding path.

Version `0.1` content should state that the initial card-mode release added these six cards:

1. **The Tower** — transforms a rook into a stationary fortress that attacks within its range.
2. **The Charmer** — transforms a pawn and allows it to control an enemy piece under the defined range/cooldown rules.
3. **Small Reinforcements** — summons a knight or bishop onto a valid home-side square when the clock condition is met.
4. **The Abyss** — turns three valid empty squares into holes while preserving board connectivity.
5. **Redeployment** — lets a player rearrange the rook/knight/bishop back-rank slots while king and queen remain fixed.
6. **Major Conflict** — creates a temporary bounded conflict zone that restricts non-royal pieces.

Use `version: "0.1"`, `published: true`, and a fixed `releasedAt` timestamp for the initial seed. The seed summary should mention the card-mode foundation, lobby/room flow, card selection, and synchronized gameplay where those are part of the 0.1 release.

### 6. Tests and verification

Add `src/services/changelogService.test.ts` for query mapping, ordering parameters, five-item limit, cursor handling, published filtering, and conversion of Firestore timestamps. Mock the Firestore functions rather than connecting tests to production Firebase.

Add component tests if the current test setup supports React rendering; otherwise keep the UI behavior testable through extracted pagination/state helpers and verify manually. At minimum verify:

- Initial lobby load displays at most five entries.
- Load more appends older entries and stops when `hasMore` is false.
- Loading, empty, error, retry, and duplicate-click states behave correctly.
- Version 0.1 displays all six card names and their summaries.
- `npm run build`, `npm test`, and `npm run lint` pass.
- With Firebase Emulator or a staging project, import the seed, confirm the query, verify unauthenticated/client writes are rejected, and check the lobby end-to-end.

## Critical files

- `Chess-Game/src/features/lobby/LobbyScreen.tsx` — render the new section at the bottom.
- `Chess-Game/src/features/lobby/ChangelogSection.tsx` — new paginated UI component.
- `Chess-Game/src/services/changelogService.ts` — new Firestore query/service.
- `Chess-Game/src/types/changelog.ts` — new typed contract.
- `Chess-Game/src/lib/firebase.ts` — reuse existing `db`; likely no code change.
- `Chess-Game/firestore.rules` — read-only changelog access and unchanged user protections.
- `Chess-Game/docs/changelogs/0.1.json` — version 0.1 seed payload and six-card summary.
- `Chess-Game/src/services/changelogService.test.ts` — service tests.

## Verification

Run unit tests, lint, and production build. Load the lobby with emulator/staging Firestore containing more than five published entries, confirm the first five are newest, click **Load more** repeatedly, confirm older entries append without duplicates, and test empty/error/retry states. Verify Firestore rules prevent client writes and that the imported 0.1 record contains all six cards.
