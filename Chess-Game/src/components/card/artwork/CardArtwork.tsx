import type { CardDefinition } from '../../../cards/catalog';
import { TheCharmerArtwork } from './TheCharmerArtwork';
import { TheTowerArtwork } from './TheTowerArtwork';
import { MajorConflictArtwork } from './MajorConflictArtwork';
import { RedeploymentArtwork } from './RedeploymentArtwork';
import { TheAbyssArtwork } from './TheAbyssArtwork';
import { SmallReinforcementsArtwork } from './SmallReinforcementsArtwork';
import { ShadowHorsemanArtwork } from './ShadowHorsemanArtwork';
import { SoulLanternArtwork } from './SoulLanternArtwork';
import { TheSpiritArtwork } from './TheSpiritArtwork';

export function CardArtwork({ card, className = '' }: { card: CardDefinition; className?: string }) {
  if (card.id === 'tower') return <TheTowerArtwork className={className} />;
  if (card.id === 'charmer') return <TheCharmerArtwork className={className} />;
  if (card.id === 'major-conflict') return <MajorConflictArtwork className={className} />;
  if (card.id === 'redeployment') return <RedeploymentArtwork className={className} />;
  if (card.id === 'abyss') return <TheAbyssArtwork className={className} />;
  if (card.id === 'small-reinforcements') return <SmallReinforcementsArtwork className={className} />;
  if (card.id === 'shadow-horseman') return <ShadowHorsemanArtwork className={className} />;
  if (card.id === 'soul-lantern') return <SoulLanternArtwork className={className} />;
  if (card.id === 'the-spirit') return <TheSpiritArtwork className={className} />;

  return (
    <img
      src={`/assets/card-icon/${card.color}-card-icon.png`}
      alt={card.name}
      className={`object-contain ${className}`}
    />
  );
}
