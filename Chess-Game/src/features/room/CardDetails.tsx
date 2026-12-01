import { CardTemplate, type CardPreset } from '../../components/card/CardTemplate';
import type { CardDefinition, CardColor } from '../../cards/catalog';

function theme(color: CardColor): CardPreset | string {
  return color === 'bronze' ? '#B87333' : color;
}

function icon(color: CardColor) {
  return `/assets/card-icon/${color}-card-icon.png`;
}

export function CardDetails({ card, selected }: { card: CardDefinition | null; selected: boolean }) {
  if (!card) return <p className="flex min-h-48 items-center justify-center text-sm text-text-muted">Click a card to see its details.</p>;
  return (
    <div className="space-y-3">
      <CardTemplate theme={theme(card.color)} width="100%" footer={card.name.replace(/^The /, '')}>
        <div className="flex h-full w-full flex-col items-center justify-center gap-3">
          <img src={icon(card.color)} alt="" className="w-1/2 object-contain" />
          <span className="rounded-full bg-surface-raised px-3 py-1 text-xs font-bold">{card.points} PTS</span>
        </div>
      </CardTemplate>
      <div>
        <h2 className="text-lg font-bold">{card.name}</h2>
        <p className="text-xs uppercase tracking-wide text-text-muted">{card.color} · {card.points} points</p>
      </div>
      <p className="text-sm leading-relaxed text-text-muted">{card.description}</p>
      {card.prepEffect && <p className="text-xs text-card-bronze">Applies during deployment, before the game starts.</p>}
      {card.transformedSprite && <p className="text-xs text-text-muted">Transformed piece: {card.transformedSprite}</p>}
      {selected && <p className="rounded-md bg-card-green/15 px-3 py-2 text-sm font-medium text-card-green">In deck</p>}
    </div>
  );
}
