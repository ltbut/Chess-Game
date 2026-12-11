import { getCard } from '../../cards/catalog';
import { Button } from '../ui/Button';
import { iconByColor } from './cardIcons';
import {
  REINFORCEMENTS_CARD_ID,
  MAJOR_CONFLICT_CARD_ID,
  REINFORCEMENTS_CLOCK_THRESHOLD_MS,
  CARD_OPENING_LOCK_FULL_MOVES,
  type InGameCardId,
} from '../../services/cardLogic';
import type { RoomCardSide } from '../../types/room';
import { X, Zap } from 'lucide-react';

function stringArray(value: unknown): string[] {
  if (Array.isArray(value)) return value.filter((item): item is string => typeof item === 'string');
  if (!value || typeof value !== 'object') return [];
  return Object.keys(value).sort((a, b) => Number(a) - Number(b)).map((key) => (value as Record<string, unknown>)[key]).filter((item): item is string => typeof item === 'string');
}

/** The piece Small Reinforcements may summon. */
export type SummonRole = 'knight' | 'bishop';

export interface CardPanelProps {
  side: RoomCardSide | undefined;
  isMyTurn: boolean;
  isGameOver: boolean;
  fullMoveNumber: number;
  /** The owner's current clock, in milliseconds. Gates Small Reinforcements. */
  clockMs?: number;
  /** True when either player already has an active Major Conflict. */
  majorConflictActive?: boolean;
  targetingCard: InGameCardId | null;
  targetCount: number;
  /** Whether one eligible Tower/Charmer transformation piece is selected. */
  transformationTargetSelected?: boolean;
  /** The piece chosen for the active Small Reinforcements targeting. */
  summonRole: SummonRole | null;
  /** A validation message from the last targeting click, when the target is invalid. */
  targetError: string | null;
  pending: boolean;
  onStartTargeting: (cardId: InGameCardId) => void;
  onSummonRole: (role: SummonRole) => void;
  onConfirm: () => void;
  onCancel: () => void;
}

/** The in-game card action panel (sidebar on desktop, compact tray on mobile). */
export function CardPanel({
  side,
  isMyTurn,
  isGameOver,
  fullMoveNumber,
  clockMs,
  majorConflictActive = false,
  targetingCard,
  targetCount,
  transformationTargetSelected = false,
  summonRole,
  targetError,
  pending,
  onStartTargeting,
  onSummonRole,
  onConfirm,
  onCancel,
}: CardPanelProps) {
  const deck = stringArray(side?.deck);
  if (!deck.length) return null;

  const used = stringArray(side?.used);
  const clockLocked =
    clockMs !== undefined && clockMs >= REINFORCEMENTS_CLOCK_THRESHOLD_MS;

  return (
    <section className="bg-surface border border-line rounded-lg p-3">
      <div className="flex items-center justify-between mb-2">
        <p className="text-xs font-semibold text-text-muted">Cards</p>
        {targetingCard && (
          <button onClick={onCancel} className="text-text-muted hover:text-text" aria-label="Cancel targeting">
            <X className="w-4 h-4" />
          </button>
        )}
      </div>
      <div className="flex gap-2 flex-wrap">
        {deck.map((id) => {
          const card = getCard(id);
          if (!card || !card.color) return null;
          const isReinforcements = id === REINFORCEMENTS_CARD_ID;
          const isMajorConflict = id === MAJOR_CONFLICT_CARD_ID;
          const isUsed = used.includes(id);
          const cooldownRaw = side?.cooldowns?.[id];
          const cooldown =
            typeof cooldownRaw === 'number' && cooldownRaw > 0 ? Math.floor(cooldownRaw) : 0;
          const lockedByOpening = fullMoveNumber < CARD_OPENING_LOCK_FULL_MOVES;
          // A counting-down label, like a cooldown: how many full moves are
          // left before the opening lock lifts (e.g. "Move 5" on the first
          // full move, "Move 1" on the fifth).
          const openingMovesLeft = CARD_OPENING_LOCK_FULL_MOVES - fullMoveNumber;
          const available = isMyTurn && !isGameOver && !isUsed && (
            isReinforcements
              ? !clockLocked
              : isMajorConflict
                ? !majorConflictActive
                : cooldown === 0 && !lockedByOpening
          );

          // A short status line under the card name.
          let status: string | null = null;
          if (isUsed) status = 'Used';
          else if (isReinforcements) {
            status = '<5:00';
          } else if (isMajorConflict) {
            status = '5×5';
          } else {
            if (cooldown > 0) status = `${cooldown} turns`;
            else if (lockedByOpening) status = `Move ${openingMovesLeft}`;
          }

          const hint = isUsed
            ? 'Already used this game'
            : isReinforcements && clockLocked
              ? 'Usable once your clock is under 5:00'
              : isMajorConflict && majorConflictActive
                ? 'A Major Conflict zone is already active'
                : isMajorConflict
                  ? 'Choose the center cell to place a 5×5 zone'
                : lockedByOpening && !isReinforcements
                ? 'Unlocks from move 6'
                : cooldown > 0 && !isReinforcements
                  ? `Cooldown: ${cooldown} turns`
                  : card.name;

          return (
            <button
              key={id}
              type="button"
              disabled={!available || pending}
              onClick={() => onStartTargeting(id as InGameCardId)}
              className={`relative flex min-w-20 flex-1 flex-col items-center rounded-lg border p-2 text-xs transition-colors ${targetingCard === id ? 'border-card-green bg-card-green/15' : 'border-line bg-surface-raised'} ${available ? 'hover:border-card-green' : 'opacity-45 cursor-not-allowed'}`}
              title={hint}
            >
              <img src={iconByColor[card.color]} alt="" className="w-8 h-8 object-contain" />
              <span className="mt-1 text-center leading-tight">{card.name}</span>
              {status && <span className="mt-1 text-[10px] text-text-muted">{status}</span>}
              {available && (
                <Zap className={`absolute right-1 top-1 w-3 h-3 ${isReinforcements ? 'text-card-green' : 'text-card-blue'}`} />
              )}
            </button>
          );
        })}
      </div>

      {(targetingCard === 'tower' || targetingCard === 'charmer' || targetingCard === 'the-spirit') && (
        <div className="mt-3 rounded-md bg-card-gold/10 p-2 text-sm">
          <p className="text-card-gold font-medium">
            Choose one eligible {targetingCard === 'tower' ? 'rook' : 'pawn'} ({transformationTargetSelected ? '1/1' : '0/1'})
          </p>
          <p className="mt-1 text-xs text-text-muted">
            Only your untransformed {targetingCard === 'tower' ? 'rooks' : 'pawns'} are highlighted.
          </p>
          <div className="mt-2 flex gap-2">
            <Button variant="secondary" size="sm" onClick={onCancel} disabled={pending}>Cancel</Button>
            <Button size="sm" onClick={onConfirm} disabled={!transformationTargetSelected || pending}>
              {pending ? 'Using…' : `Use ${targetingCard === 'tower' ? 'The Tower' : targetingCard === 'charmer' ? 'The Charmer' : 'The Spirit'}`}
            </Button>
          </div>
        </div>
      )}

      {targetingCard === 'major-conflict' && (
        <div className="mt-3 rounded-md bg-card-purple/10 p-2 text-sm">
          <p className="text-card-purple font-medium">Choose the center for up to 25 cells ({targetCount > 0 ? 1 : 0}/1)</p>
          {targetError && <p className="mt-1 text-xs text-danger">{targetError}</p>}
          <p className="text-xs text-text-muted mt-1">The zone covers up to 25 cells and traps non-royal pieces for up to 10 of your turns.</p>
          <div className="mt-2 flex gap-2">
            <Button variant="secondary" size="sm" onClick={onCancel} disabled={pending}>Cancel</Button>
            <Button size="sm" onClick={onConfirm} disabled={targetCount === 0 || pending}>{pending ? 'Placing…' : 'Place zone'}</Button>
          </div>
        </div>
      )}

      {targetingCard === 'abyss' && (
        <div className="mt-3 rounded-md bg-card-blue/10 p-2 text-sm">
          <p className="text-card-blue font-medium">Choose 3 empty squares ({targetCount}/3)</p>
          <p className="text-xs text-text-muted mt-1">This is a free action and does not end your turn.</p>
          <div className="mt-2 flex gap-2">
            <Button variant="secondary" size="sm" onClick={onCancel} disabled={pending}>Cancel</Button>
            <Button size="sm" onClick={onConfirm} disabled={targetCount !== 3 || pending}>
              {pending ? 'Using…' : 'Use The Abyss'}
            </Button>
          </div>
        </div>
      )}

      {targetingCard === 'small-reinforcements' && (
        <div className="mt-3 rounded-md bg-card-green/10 p-2 text-sm">
          <p className="text-card-green font-medium">
            Choose 1 empty square on your home half ({targetCount}/1)
          </p>
          <p className="text-xs text-text-muted mt-1">
            This card consumes your turn. Which piece do you summon?
          </p>
          <div className="mt-2 flex gap-2">
            <Button
              variant={summonRole === 'knight' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => onSummonRole('knight')}
              disabled={pending}
              className={summonRole === 'knight' ? 'bg-card-green' : ''}
            >
              Knight
            </Button>
            <Button
              variant={summonRole === 'bishop' ? 'primary' : 'secondary'}
              size="sm"
              onClick={() => onSummonRole('bishop')}
              disabled={pending}
              className={summonRole === 'bishop' ? 'bg-card-green' : ''}
            >
              Bishop
            </Button>
          </div>
          <div className="mt-2 flex gap-2">
            <Button variant="secondary" size="sm" onClick={onCancel} disabled={pending}>
              Cancel
            </Button>
            <Button size="sm" onClick={onConfirm} disabled={targetCount !== 1 || !summonRole || pending}>
              {pending ? 'Summoning…' : 'Summon'}
            </Button>
          </div>
        </div>
      )}
    </section>
  );
}
