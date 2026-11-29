# Major Conflict: maximum 25 cells plan

## Context

Major Conflict currently rejects centers near the edge and only permits a full 5×5 area. The requested rule is a maximum of 25 cells: clicking any active-board center is valid, and the 5×5 window is clipped to the 8×8 board boundaries. The clipped area may contain fewer than 25 cells. The area must still contain at least one non-royal white piece and one non-royal black piece. There remains only one active Major Conflict on the board.

## Approved behavior

- Any active board cell (rows/columns 1–8) can be selected as the center.
- The intended window is center ±2 rows/columns, clipped to rows/columns 1–8.
- Persist the clipped rectangle as `[topRow, leftCol, height, width]`, with dimensions between 3 and 5 depending on edge proximity.
- Keep the two-side non-royal-piece requirement for the clipped region.
- Remove the “not enough room for 25 squares” error for edge centers.
- Preview and active overlay highlight exactly the clipped cells; the card copy says “up to 25 cells”.
- Keep the existing one-active-barrier server and UI gate.

## Implementation

1. Update `VariantEngine.applyMajorConflict` to accept centers 1–8, compute `top = max(1, centerRow-2)`, `bottom = min(8, centerRow+2)`, and equivalent columns, then use the clipped height/width for piece validation and persisted `BarrierState.box`. Update comments/errors and tests for corner, edge, center, and both-side validation.
2. Update `MatchScreen` targeting to accept any active-board cell. Generate the clipped preview list from the clicked center. Store the selected center separately (or derive it robustly) so confirmation sends the actual clicked center rather than relying on `targetCells[12]`, which is invalid for clipped lists. Remove the edge error and confirm when a center exists, regardless of preview length.
3. Update `CardPanel` copy/count: show “Choose the center for up to 25 cells”, show the selected state based on a boolean/target presence rather than `targetCount === 25`, and enable confirmation for any non-empty clipped preview.
4. Keep `BoardGrid`’s active overlay logic rectangle-based; it will naturally render the clipped persisted box. Update center countdown badge placement to remain inside the clipped box (e.g. clamp the center coordinate to the persisted rectangle if needed). Keep the translucent purple fill and no border.
5. Update catalog text and all stale 5×5/full-area comments/tests. Add tests for corner clipping, edge clipping, center 25 cells, and clipped-region two-side validation.
6. Verify with TypeScript, Vitest, ESLint, and production build.
