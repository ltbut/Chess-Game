# Plan: Redesign lobby and integrate room creation

## Context

The current lobby is a simple vertical layout and sends users to a separate `/create-room` screen. The requested design is a denser tactical dashboard like the reference image: a top navigation bar, title and mode toggle, an integrated Play with a Friend panel, a two-column stats/time-control layout, and a changelog strip at the bottom. Room creation must happen directly in the lobby; the standalone `/create-room` flow should no longer be used.

## Recommended approach

### 1. Move room creation state and action into the lobby

Update `src/features/lobby/LobbyScreen.tsx` to own:

- Game mode selection (`classic` / `card`) using the existing `RoomMode` type.
- Selected time control and increment using the existing `TIME_CONTROLS` and `useGameStore`.
- Create-room loading/error state.
- Inline room code generation/display and copy action after successful creation, then navigate to `/room/{roomId}` as the existing flow does.
- Join-room code input, validation, loading/error state, and `roomService.joinRoom()` call, then navigate to `/room/{code}`.

The existing create-room and join-room service calls and player identity construction should be reused from `CreateRoomScreen.tsx` and `JoinRoomScreen.tsx`, not duplicated with different data semantics. Extract a small shared player identity helper only if needed to avoid duplication.

The lobby panel should present:

- Two side-by-side actions/fields for Create Room and Join Room.
- A compact mode toggle matching the reference (`Chessard (Thẻ bài)` and `Classic Chess`).
- Time control cards (`1+0`, `3+2`, `5+3`, `10+5` or the closest supported controls), while preserving the actual configured values used by `roomService`. If a reference preset is not currently supported, add it to `TIME_CONTROLS` only after checking all consumers and tests; otherwise label the existing presets accurately.
- Create and join buttons with inline validation and disabled/loading states.

### 2. Redesign the lobby visual hierarchy

Replace the current generic `max-w-4xl` layout with a responsive dashboard container matching the screenshot:

- Full-screen `/assets/lobby/bg.jpg` background with a dark navy overlay.
- Header with Chessard branding, online/season badge, utility buttons, avatar, display name, and ELO; retain the existing sign-out menu behavior.
- Main heading and subtitle.
- Mode selector aligned to the heading.
- Desktop two-column grid: wider left column for Play with a Friend and Time Control, narrower right column for Your Stats.
- Bottom full-width Changelogs panel using the existing `ChangelogSection` behavior.
- Mobile layout collapses to one column, keeps all controls usable, and avoids horizontal overflow.

Use existing UI tokens/components where they fit (`Card`, `Button`, `Badge`, `Input`) and use Lucide icons. Do not hardcode fake rank/stat values beyond the current profile fallback; render available profile values and keep absent data clearly labeled.

### 3. Stats and changelog presentation

Adapt the existing stats area into compact ELO cards for Classic ELO, Card ELO, and saved decks. Preserve profile-derived values and add small supporting labels only where data exists.

Keep `ChangelogSection` at the bottom, but adjust its wrapper/layout if necessary so its first five newest Firestore entries appear as compact release cards on desktop and stack cleanly on mobile. The existing pagination, loading, error, and retry behavior remains intact.

### 4. Remove the standalone create-room route

Update `src/App.tsx`:

- Remove the `CreateRoomScreen` import.
- Remove the `/create-room` route.
- Keep `/join-room` only if it remains useful as a deep-link fallback; the new primary join flow is inline in the lobby. Prefer redirecting `/create-room` to `/lobby` rather than leaving a dead route, so existing bookmarks do not produce an unexpected 404.
- Keep `/room/:roomId`, `/card-select/:roomId`, `/match/:roomId`, `/result`, and auth routing unchanged.

The old `CreateRoomScreen.tsx` can remain temporarily unused for safe rollback, but should not be reachable from the UI. If the project prefers removal, delete it only after verifying no imports remain.

### 5. Tests and verification

Add or update tests for the extracted lobby room actions/helpers where practical:

- Correct player identity and selected time control are passed to `roomService.createRoom()`.
- Invalid join codes are rejected before the service call.
- Mode toggle passes `classic` or `card` correctly.
- Loading/error states prevent duplicate submissions.
- `/create-room` redirects to `/lobby` and lobby no longer navigates there.

Run:

```bash
npm test
npm run build
npm run lint
```

Manually verify at desktop and mobile widths:

- Lobby matches the reference hierarchy.
- Create Room works without leaving `/lobby` before navigation to the waiting room.
- Join Room works from the inline code field.
- Classic/Card mode selection is visible and changes the created room mode.
- Time controls persist into room creation.
- Stats and changelogs remain visible.
- No horizontal scrolling or clipped controls on mobile.

## Critical files

- `Chess-Game/src/features/lobby/LobbyScreen.tsx` — primary redesign and inline create/join flows.
- `Chess-Game/src/features/lobby/ChangelogSection.tsx` — compact responsive changelog presentation if needed.
- `Chess-Game/src/App.tsx` — remove standalone create-room route and redirect legacy path.
- `Chess-Game/src/features/room/CreateRoomScreen.tsx` — source pattern for room creation; likely becomes unused.
- `Chess-Game/src/features/room/JoinRoomScreen.tsx` — source pattern for join validation; likely remains as fallback.
- `Chess-Game/src/stores/useGameStore.ts` — existing time-control state and presets.
- `Chess-Game/src/services/roomService.ts` — reuse existing create/join APIs.
- `Chess-Game/src/contexts/authContextDefinition.ts` — available profile/stat fields.
