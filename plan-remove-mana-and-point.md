# Plan: Remove mana and points from the card system

## Context

`CardDefinition` carries `points` (deck-building value) and `mana` (play cost) plus a `rarity` tier. None of these are used by any game logic: deck validation only enforces color uniqueness and max 3 cards, there is no mana pool and no point-based deck cap. They exist only as data shown on the collection screen. This plan removes `points`, `mana` and `rarity` from the whole system so the card model stays minimal.

## Scope (verified by search)

Only three files reference these fields — no service or engine code does:
- `src/cards/catalog.ts` — type + all 8 card entries.
- `src/cards/catalog.test.ts` — one assertion on `major-conflict` points.
- `src/features/collection/CollectionScreen.tsx` — `CollectionDetails` renders `mana`/`points`/`rarity`.

The `points` matches inside `CardTemplate.tsx` are SVG `polygon points` attributes — unrelated, leave them alone.

## Steps

### 1. `src/cards/catalog.ts`
- Remove the `CardRarity` type and its export.
- Remove `points: number`, `mana?: number`, `rarity?: CardRarity` from `CardDefinition`.
- Delete every `points`, `mana`, `rarity` key from the 8 `CARD_CATALOG` entries.
- Drop the `points` mention from the file's header comment.

### 2. `src/cards/catalog.test.ts`
- Remove the `expect(getCard('major-conflict')?.points).toBe(5)` assertion.

### 3. `src/features/collection/CollectionScreen.tsx`
In `CollectionDetails`:
- Remove the `Mana` fallback stat that reads `card.mana ?? card.points`.
- Remove the `rarity` display (`card.rarity ?? 'Card'`); show the card's `color` only.
- Keep `card.stats` and `card.rules` as-is; their fallbacks no longer reference removed fields.

## Verification

```bash
npm run build
npm test
```

Type-checking confirms no other file still references the removed fields. The collection screen continues to render stats/rules for every card.
