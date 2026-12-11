# Plan: Implement The Spirit card skill

## Context

The Spirit is a Silver card currently marked as "Coming soon" in the collection. This plan implements its full in-game mechanics:
- One-time transformation: choose one own pawn and turn it into The Spirit.
- Skill: when The Spirit captures an enemy non-king piece, that piece switches sides, stays on the destination square, and The Spirit disappears. If the captured piece was a transformed piece (Tower/Charmer), it loses all special abilities and reverts to its base role.
- One-shot card: consumes the turn, marks the card as used, no cooldown.
- Respects opening lock (cards unlock from move 6).
- No mana/points system in catalog.

The implementation follows the existing patterns used by Tower, Charmer, and other cards.

## Recommended approach

### 1. Extend the card catalog (`src/cards/catalog.ts`)

Update the existing `the-spirit` entry:
- Remove `mana`, `points`, `rarity` fields
- Keep `target: 'Quân'`, `transformedSprite: 'the-spirit'`
- Update `description` with clear one-line summary
- Add `stats` and `rules` fields matching the new mechanics

### 2. Extend card logic types and constants (`src/services/cardLogic.ts`)

- Add `'the-spirit'` to `InGameCardId` union.
- Add `SPIRIT_CARD_ID = 'the-spirit'` constant.
- Extend `cardUnavailableReason`:
  - Allow transform if card in deck and not used.
  - Allow skill if The Spirit transformed piece exists and it's the owner's turn.
  - Respect opening lock (move 6) like Tower/Charmer skills.
  - Check if card already used (one-shot).
- Add `cardUsed` check for one-shot tracking.

### 3. Add Spirit skill to VariantEngine (`src/engine/VariantEngine.ts`)

- Add `applySpiritSkill(owner, spiritSquare, targetSquare)`:
  - Validate owner has a Spirit on `spiritSquare`.
  - Target square must contain an enemy non-king piece.
  - Cannot capture King.
  - The captured piece changes color to owner's color.
  - The Spirit piece is removed from board and from `transformed` map.
  - If captured piece was transformed (Tower/Charmer), it reverts to base role (rook/pawn) and loses transformed state.
  - Returns new FEN and updated `transformed` map.

### 4. Update roomService (`src/services/roomService.ts`)

- Import `SPIRIT_CARD_ID` from cardLogic.
- In `useCard`:
  - Add branch for `SPIRIT_CARD_ID`.
  - Expect `targets.length === 1` (the destination square of the capture).
  - Look up the Spirit piece from `transformed` map (like Tower/Charmer).
  - Call `engine.applySpiritSkill(color, spiritSquare, targetSquare)`.
  - On success:
    - Mark card as used (`cardState/${color}/used`).
    - Write move to history with type `'card'`, `cardId: 'the-spirit'`.
    - Update `boardState` with new FEN, lastMove, and updated `transformed` map.
    - Flip turn using `withTurnConsumed` (skill consumes turn).

### 5. Update card catalog entry (`src/cards/catalog.ts`)

- Complete the `the-spirit` entry:
  - `id: 'the-spirit'`
  - `name: 'The Spirit'`
  - `color: 'silver'`
  - `target: 'Quân'`
  - `transformedSprite: 'the-spirit'`
  - `description`: clear one-line summary
  - `stats`: ['Quân cờ', 'Tốt'], ['Hiệu tục', '1 lần'], ['Hồi chiêu', 'Không dùng lại']
  - `rules`: array describing the skill

### 6. Collection screen (`src/features/collection/CollectionScreen.tsx`)

- The Spirit already exists in catalog with proper artwork.
- Remove `comingSoon` flag logic for `'the-spirit'`.
- The card should appear normally in the Silver tab without "Coming soon" badge.

### 7. Card artwork

- `CardArtwork` already routes `'the-spirit'` to `TheSpiritArtwork` (created earlier).
- `TheSpiritArtwork` uses `/assets/pieces/black/the-spirit.png` (already exists).

### 8. Tests

- Add unit tests in `src/services/cardLogic.test.ts` for:
  - `cardUnavailableReason` with the-spirit.
  - `cardUsed` check for the-spirit.
- Add engine tests in `src/engine/VariantEngine.test.ts` for:
  - `applySpiritSkill` success case.
  - Capturing normal piece.
  - Capturing Tower/Charmer reverts to base.
  - Cannot capture King.
  - Cannot capture own piece.
  - Spirit disappears after skill.

## Critical files to modify

| File | Changes |
|------|---------|
| `src/cards/catalog.ts` | Complete the-spirit entry, remove mana/points/rarity |
| `src/services/cardLogic.ts` | Add SPIRIT_CARD_ID, extend InGameCardId, cardUnavailableReason, cardUsed |
| `src/engine/VariantEngine.ts` | Add applySpiritSkill method |
| `src/services/roomService.ts` | Handle the-spirit in useCard |
| `src/features/collection/CollectionScreen.tsx` | Remove Coming soon for the-spirit |

## Verification

```bash
npm run build
npm test
npm run test:engine
```

Manual verification:
1. Open `/collection` → Silver tab → The Spirit should show without "Coming soon".
2. Create a Card mode room → pick The Spirit → start game.
3. Transform a pawn into The Spirit.
4. On later turn, use The Spirit to capture an enemy piece.
5. Verify captured piece changes color, The Spirit vanishes.
6. Capture a Tower/Charmer → verify it reverts to rook/pawn.
7. Cannot capture King.
8. Card marked used, cannot reuse.