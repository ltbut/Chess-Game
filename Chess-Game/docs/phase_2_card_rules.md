# Phase 2 Card Rules

## The Tower

- Transformation: transforms one own rook into The Tower.
- Normal movement: The Tower is stationary.
- Skill: destroys one enemy non-king piece within the 5x5 range.
- Cooldown: 3 turns of the owner's normal moves.
- A captured Tower loses its transformed state.

## The Charmer

- Transformation: transforms one own pawn into The Charmer.
- Normal movement: moves like a king and may capture enemy pieces.
- Skill: selects one enemy non-king piece within the 5x5 range and makes it perform one legal move.
- A Charmer-controlled piece may move only to an empty square; the skill never captures.
- Cooldown: 6 turns of the owner's normal moves.
- The controlled piece remains on its destination square after the skill.

## Turn and persistence rules

- Transformations consume the owner's turn.
- Tower and Charmer skills consume the owner's turn.
- Card skills write the resulting FEN, transformed map, cooldown, last move, and move history atomically.
- A normal move carries a transformed piece's state to its new square.
- Capturing a transformed piece removes its entry from the transformed map.

## Security boundary

The client engine validates card effects and normal moves. Realtime Database rules enforce authentication, player ownership, turn ownership, and turn changes, but do not reproduce full chess/card legality. The client-first limitation is intentional for this phase and must be revisited before ranked or adversarial play.
