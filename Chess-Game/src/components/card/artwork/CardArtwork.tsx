import type { CardDefinition } from '../../../cards/catalog';
import { TheCharmerArtwork } from './TheCharmerArtwork';
import { TheTowerArtwork } from './TheTowerArtwork';

export function CardArtwork({ card, className = '' }: { card: CardDefinition; className?: string }) {
  if (card.id === 'tower') return <TheTowerArtwork className={className} />;
  if (card.id === 'charmer') return <TheCharmerArtwork className={className} />;

  return (
    <img
      src={`/assets/card-icon/${card.color}-card-icon.png`}
      alt={card.name}
      className={`object-contain ${className}`}
    />
  );
}
