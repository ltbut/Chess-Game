import { Button } from '../ui/Button';
import { getCard } from '../../cards/catalog';
import type { TransformedPiece } from '../../types/room';
import type { InGameCardId } from '../../services/cardLogic';

interface SpecialPiecePanelProps {
  square: string;
  piece: TransformedPiece;
  cooldown: number;
  isMyTurn: boolean;
  pending: boolean;
  onSkill: () => void;
  onMove: () => void;
  onConfirm: () => void;
  onCancel: () => void;
  targetSelected: boolean;
  targetLabel: string;
  onClose: () => void;
}

/** Shared context panel for all transformed pieces. */
export function SpecialPiecePanel({
  square,
  piece,
  cooldown,
  isMyTurn,
  pending,
  onSkill,
  onMove,
  onConfirm,
  onCancel,
  targetSelected,
  targetLabel,
  onClose,
}: SpecialPiecePanelProps) {
  const card = getCard(piece.cardId as InGameCardId);
  const isTower = piece.cardId === 'tower';
  const isCharmer = piece.cardId === 'charmer';
  const isSpirit = piece.cardId === 'the-spirit';
  const description = isTower
    ? 'Cannot move. Destroy an enemy piece within the 5×5 skill range.'
    : isCharmer
      ? 'Moves one square like a king. Its skill controls an enemy piece without capturing.'
      : card?.description ?? 'Special piece skill.';

  return (
    <section className="fixed z-30 inset-x-3 bottom-3 md:static md:z-auto bg-surface border border-card-gold rounded-lg p-3 shadow-lg" aria-label="Special piece panel">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-xs text-text-muted">Special piece · {square}</p>
          <h2 className="font-semibold text-text">{card?.name ?? piece.cardId}</h2>
        </div>
        <button type="button" onClick={onClose} className="text-text-muted hover:text-text" aria-label="Close special piece panel">×</button>
      </div>
      <p className="mt-2 text-xs text-text-muted">{description}</p>
      {isSpirit ? (
        <p className="mt-2 text-xs font-medium text-card-gold">
          Passive — the effect triggers automatically when the Spirit captures.
        </p>
      ) : (
        <p className="mt-2 text-xs font-medium">
          {cooldown > 0 ? `Skill cooldown: ${cooldown} turns` : 'Skill ready'}
        </p>
      )}
      {(isCharmer || isSpirit) && (
        <Button className="mt-3 w-full" size="sm" variant="secondary" onClick={onMove} disabled={!isMyTurn || pending}>
          {isSpirit ? 'Move / capture like a king' : 'Move / capture like a king'}
        </Button>
      )}
      {(isTower || isCharmer) && (
        <Button
          className="mt-2 w-full"
          size="sm"
          onClick={onSkill}
          disabled={!isMyTurn || pending || cooldown > 0}
        >
          {pending ? 'Preparing…' : isTower ? 'Choose Tower target' : 'Use Charmer skill'}
        </Button>
      )}
      {targetSelected && (
        <>
          <p className="mt-2 text-xs text-card-gold">{targetLabel}</p>
          <div className="mt-2 flex gap-2">
            <Button size="sm" className="flex-1" onClick={onConfirm} disabled={pending}>
              {pending ? 'Using…' : 'Confirm skill'}
            </Button>
            <Button size="sm" variant="secondary" onClick={onCancel} disabled={pending}>
              Cancel
            </Button>
          </div>
        </>
      )}
    </section>
  );
}
