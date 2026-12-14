import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { Button } from '../../components/ui/Button';
import { CardTemplate } from '../../components/card/CardTemplate';
import type { CardPreset } from '../../components/card/cardTheme';
import { LoadingAnimation } from '../../components/common/LoadingAnimation';
import { Piece } from '../board/components/Piece';
import { useAuth } from '../../contexts/useAuth';
import { roomService, CARD_SELECT_MS } from '../../services/roomService';
import {
  CARD_CATALOG,
  DECK_SIZE,
  getCard,
  isValidDeck,
  type CardColor,
  type CardDefinition,
} from '../../cards/catalog';
import {
  DEFAULT_ARRANGEMENT,
  isValidArrangement,
  type RearrangedRole,
} from '../../engine/deployment';
import type { Room } from '../../types/room';
import { Check, Loader2, Sparkles, Timer, X } from 'lucide-react';
import { CardDetails } from './CardDetails';
import { CardArtwork } from '../../components/card/artwork/CardArtwork';

const COLORS: { id: CardColor; label: string }[] = [
  { id: 'gold', label: 'Vàng' },
  { id: 'silver', label: 'Bạc' },
  { id: 'bronze', label: 'Đồng' },
  { id: 'green', label: 'Xanh lá' },
  { id: 'blue', label: 'Xanh lam' },
  { id: 'purple', label: 'Tím' },
];

const colorText: Record<CardColor, string> = {
  gold: 'text-amber-300', silver: 'text-slate-200', bronze: 'text-orange-300',
  green: 'text-emerald-300', blue: 'text-sky-300', purple: 'text-violet-300',
};

const colorBorder: Record<CardColor, string> = {
  gold: 'border-amber-300/50', silver: 'border-slate-300/40', bronze: 'border-orange-300/40',
  green: 'border-emerald-300/40', blue: 'border-sky-300/40', purple: 'border-violet-300/40',
};

/** The eight back-rank files, shown left to right. */
const FILE_LETTERS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;

/** The slot index (into the arrangement) of each rearrangeable file cell. */
function slotIndexForCell(cell: number): number | null {
  // Cells 0,1,2 are slots 0,1,2 (files a,b,c); cells 5,6,7 are slots 3,4,5
  // (files f,g,h). Cells 3 and 4 hold the fixed queen and king.
  return cell < 3 ? cell : cell >= 5 ? cell - 2 : null;
}

/** The card-icon sprite of a color. */
function cardIconFor(color: CardColor): string {
  return `/assets/card-icon/${color}-card-icon.png`;
}

/** Map a card color to a CardTemplate theme. */
function cardThemeFor(color: CardColor): CardPreset | string {
  const presets: Record<CardColor, CardPreset | string> = {
    gold: 'gold',
    silver: 'silver',
    green: 'green',
    blue: 'blue',
    bronze: '#B87333',
    purple: 'purple',
  };
  return presets[color];
}

/**
 * Map a card color to its Tailwind token classes. The class names are kept
 * whole (never built by concatenation) so the compiler can see them.
 */
function colorClasses(color: CardColor): { text: string; bg: string; bgSoft: string; ring: string } {
  const map: Record<
    CardColor,
    { text: string; bg: string; bgSoft: string; ring: string }
  > = {
    gold: { text: 'text-card-gold', bg: 'bg-card-gold', bgSoft: 'bg-card-gold/15', ring: 'ring-card-gold' },
    silver: { text: 'text-card-silver', bg: 'bg-card-silver', bgSoft: 'bg-card-silver/15', ring: 'ring-card-silver' },
    green: { text: 'text-card-green', bg: 'bg-card-green', bgSoft: 'bg-card-green/15', ring: 'ring-card-green' },
    blue: { text: 'text-card-blue', bg: 'bg-card-blue', bgSoft: 'bg-card-blue/15', ring: 'ring-card-blue' },
    bronze: { text: 'text-card-bronze', bg: 'bg-card-bronze', bgSoft: 'bg-card-bronze/15', ring: 'ring-card-bronze' },
    purple: { text: 'text-card-purple', bg: 'bg-card-purple', bgSoft: 'bg-card-purple/15', ring: 'ring-card-purple' },
  };
  return map[color];
}

/** A short, nameplate-sized label: the card name without its "The" and the Vietnamese gloss. */
function cardShortName(card: CardDefinition): string {
  return card.name.split(' (')[0].replace(/^The /, '');
}

/** The six color tabs, in a fixed order — a color may hold several cards. */
/**
 * The pre-match card selection stage.
 *
 * In card mode each player picks up to three cards from the six-card pool,
 * one per color, before the board opens. Both sides share a 30 second window
 * counted from the room's `prepStartMs`. Pressing Ready locks that side's
 * choice; when both sides are ready, or the window closes, the host commits
 * the room into the game and both clients follow the subscription to the board.
 */
export function CardSelectScreen() {
  const { roomId = '' } = useParams();
  const { user } = useAuth();
  const navigate = useNavigate();

  const [room, setRoom] = useState<Room | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [myReady, setMyReady] = useState(false);
  const [error, setError] = useState('');
  const [now, setNow] = useState(() => Date.now());
  const [deployment, setDeployment] = useState<RearrangedRole[]>([...DEFAULT_ARRANGEMENT]);
  const [activeColor, setActiveColor] = useState<CardColor>('gold');
  const autoReadyRef = useRef(false);
  const committedRef = useRef(false);

  /** Whether the Redeployment (bronze) card is in this side's deck. */
  const hasRedeployment = selected.includes('redeployment');

  const cards = useMemo(
    () => CARD_CATALOG.filter(
      (card) => card.color === activeColor && card.id !== 'shadow-horseman' && card.id !== 'soul-lantern',
    ),
    [activeColor],
  );

  const [detailCardId, setDetailCardId] = useState<string | null>(null);
  const detailCard = detailCardId ? getCard(detailCardId) ?? null : cards[0] ?? null;

  const myColor = useMemo(() => {
    if (!room || !user) return null;
    return roomService.getPlayerColor(room, user.uid);
  }, [room, user]);

  const isHost = myColor === 'white';

  const opponentReady = useMemo(() => {
    if (!room || !myColor) return false;
    return myColor === 'white'
      ? room.cardState.black?.ready ?? false
      : room.cardState.white?.ready ?? false;
  }, [room, myColor]);

  // The shared deadline both clients count down from.
  const timeLeftMs = room?.metadata.prepStartMs
    ? Math.max(0, room.metadata.prepStartMs + CARD_SELECT_MS - now)
    : CARD_SELECT_MS;

  // Submit this side's deck, its Redeployment arrangement, and mark ready.
  const handleReady = useCallback(async () => {
    if (!user || myReady) return;
    setError('');
    if (!isValidDeck(selected)) {
      setError('You can only choose up to three different-color cards.');
      return;
    }
    const wantsRedeployment = selected.includes('redeployment');
    if (wantsRedeployment && !isValidArrangement(deployment)) {
      setError('The back-rank arrangement must hold two rooks, two knights and two bishops.');
      return;
    }
    try {
      await roomService.selectCards(
        roomId,
        user.uid,
        selected,
        wantsRedeployment ? deployment : null,
      );
      setMyReady(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not submit your cards.');
    }
  }, [user, myReady, roomId, selected, deployment]);

  // Swap the two pieces of the Redeployment arrangement at two slots.
  const handleSwapSlots = useCallback(
    (a: number, b: number) => {
      if (myReady || a === b) return;
      setDeployment((prev) => {
        const next = [...prev];
        [next[a], next[b]] = [next[b], next[a]];
        return next;
      });
    },
    [myReady],
  );

  // Subscribe to the room so both players see each other's progress.
  useEffect(() => {
    if (!roomId) {
      navigate('/lobby');
      return;
    }
    const unsubscribe = roomService.subscribeToRoom(roomId, (updated) => {
      if (!updated) {
        navigate('/lobby');
        return;
      }
      setRoom(updated);
      if (updated.metadata.status === 'in_progress') {
        navigate(`/match/${roomId}`);
      }
    });
    return () => unsubscribe();
  }, [roomId, navigate]);

  // Tick the countdown while the stage is live.
  useEffect(() => {
    if (!room || room.metadata.status !== 'card_select') return;
    const id = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [room]);

  // Auto-ready when the window closes, keeping the current selection.
  useEffect(() => {
    if (!room || room.metadata.status !== 'card_select') return;
    if (myReady || autoReadyRef.current || timeLeftMs > 0) return;
    autoReadyRef.current = true;
    void handleReady();
  }, [room, myReady, timeLeftMs, handleReady]);

  // The host drives the transition once both are ready or the timer ends.
  useEffect(() => {
    if (!isHost || !room || room.metadata.status !== 'card_select') return;
    if (committedRef.current) return;
    const shouldCommit = (myReady && opponentReady) || timeLeftMs <= 0;
    if (!shouldCommit) return;
    committedRef.current = true;
    void roomService.commitCardSelect(roomId).catch((e: unknown) => {
      setError(e instanceof Error ? e.message : 'Could not start the game.');
      committedRef.current = false;
    });
  }, [isHost, room, myReady, opponentReady, timeLeftMs, roomId]);

  const toggleCard = useCallback(
    (id: string) => {
      setDetailCardId(id);
      if (myReady || timeLeftMs <= 0) return;
      setError('');
      setSelected((prev) => {
        const card = getCard(id);
        if (!card) return prev;
        if (prev.includes(id)) return prev.filter((c) => c !== id);
        const sameColor = prev.find((selectedId) => getCard(selectedId)?.color === card.color);
        if (sameColor) return [...prev.filter((selectedId) => selectedId !== sameColor), id];
        if (prev.length >= DECK_SIZE) {
          setError('Deck full. Remove a card first.');
          return prev;
        }
        return [...prev, id];
      });
    },
    [myReady, timeLeftMs],
  );

  if (!room) {
    return (
      <div className="min-h-screen bg-bg bg-cover bg-center bg-fixed bg-no-repeat flex items-center justify-center" style={{ backgroundImage: "linear-gradient(rgba(10, 12, 18, 0.78), rgba(10, 12, 18, 0.9)), url('/assets/lobby/bg.jpg')" }}>
        <LoadingAnimation variant="matchmaking" label="Loading card selection..." />
      </div>
    );
  }

  const totalSeconds = Math.ceil(timeLeftMs / 1000);
  const bothDone = myReady && opponentReady;

  return (
    <div className="min-h-screen bg-bg bg-cover bg-center bg-fixed bg-no-repeat flex flex-col items-center justify-center p-4" style={{ backgroundImage: "linear-gradient(rgba(10, 12, 18, 0.78), rgba(10, 12, 18, 0.9)), url('/assets/lobby/bg.jpg')" }}>
      <div className="bg-surface border border-line rounded-xl p-4 sm:p-6 w-full max-w-3xl">
        {/* Header */}
        <div className="flex items-center justify-between mb-4">
          <div className="flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-card-purple" />
            <h1 className="text-xl font-bold">Pick Your Cards</h1>
          </div>
          <div
            className={`flex items-center gap-2 px-3 py-1.5 rounded-lg font-mono text-sm ${
              totalSeconds <= 5 ? 'bg-danger/20 text-danger' : 'bg-surface-raised text-text'
            }`}
          >
            <Timer className="w-4 h-4" />
            0:{String(totalSeconds).padStart(2, '0')}
          </div>
        </div>

        <p className="text-sm text-text-muted mb-4 text-center">
          Choose up to {DECK_SIZE} cards (one per color). Click a card to add or remove it.
        </p>

        {/* Color tabs — one per card color */}
        <div className="mb-5 grid grid-cols-3 gap-1.5 rounded-lg border border-white/10 bg-[#111a2b]/80 p-1 sm:grid-cols-6">
          {COLORS.map((color) => {
            const isActive = color.id === activeColor;
            return (
              <button
                key={color.id}
                onClick={() => setActiveColor(color.id)}
                className={`rounded-md px-2 py-2 text-[10px] font-semibold transition ${isActive ? `bg-white/15 ${colorText[color.id]} ${colorBorder[color.id]} border` : 'border border-transparent text-slate-400 hover:bg-white/5'}`}
              >
                <img src={`/assets/card-icon/${color.id}-card-icon.png`} alt="" className="mx-auto mb-1 h-5 w-5 object-contain" />
                {color.label}
              </button>
            );
          })}
        </div>

        <div className="grid min-h-0 gap-4 lg:grid-cols-[minmax(0,1fr)_320px]">
          <section className="min-w-0">
            <div className="grid max-h-[min(58vh,640px)] grid-cols-2 gap-3 overflow-y-auto pr-1 sm:grid-cols-3 xl:grid-cols-4" aria-label={`${activeColor} cards`}>
              {cards.map((card) => {
                const picked = selected.includes(card.id);
                const c = colorClasses(card.color);
                return (
                  <div key={card.id} className={`relative rounded-xl transition hover:-translate-y-0.5 ${picked ? `ring-2 ${c.ring} shadow-lg` : ''}`}>
                    <CardTemplate
                      theme={cardThemeFor(card.color)}
                      animated={picked}
                      width="100%"
                      footer={cardShortName(card)}
                      onClick={() => toggleCard(card.id)}
                      className="cursor-pointer focus-within:ring-2 focus-within:ring-card-gold"
                    >
                      <div className="flex h-full w-full flex-col items-center justify-center gap-2 p-2">
                        <CardArtwork card={card} className="h-auto w-[62%] drop-shadow-lg" />
                      </div>
                    </CardTemplate>
                    {picked && <span className={`absolute right-2 top-2 flex h-5 w-5 items-center justify-center rounded-full ${c.bg} text-bg`}><Check className="h-3 w-3" /></span>}
                    <button type="button" aria-label={`View ${card.name} details`} onClick={(event) => { event.stopPropagation(); setDetailCardId(card.id); }} className="absolute bottom-2 right-2 rounded-full bg-bg/80 px-2 py-0.5 text-xs text-text-muted hover:text-text focus:outline-none focus:ring-2 focus:ring-card-gold">i</button>
                  </div>
                );
              })}
            </div>
          </section>

          <aside className="hidden max-h-[min(70vh,760px)] overflow-y-auto rounded-xl border border-line bg-surface-raised/60 p-3 lg:block">
            <CardDetails card={detailCard} selected={Boolean(detailCard && selected.includes(detailCard.id))} />
          </aside>
        </div>

        {detailCard && (
          <div className="mt-4 rounded-xl border border-line bg-surface-raised/80 p-3 shadow-lg lg:hidden">
            <div className="mb-2 flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-text-muted">Card details</span>
              <button type="button" onClick={() => setDetailCardId(null)} aria-label="Close card details" className="rounded-full p-1 text-text-muted hover:bg-surface hover:text-text"><X className="h-4 w-4" /></button>
            </div>
            <CardDetails card={detailCard} selected={selected.includes(detailCard.id)} />
          </div>
        )}

        {/* Deck summary */}
        <div className="flex items-center justify-center gap-2 mb-4">
          <span className="text-xs text-text-muted">
            Your deck: {selected.length}/{DECK_SIZE}
          </span>
          {selected.length === 0 ? (
            <span className="text-xs text-text-muted/60">— none yet</span>
          ) : (
            selected.map((id) => {
              const card = getCard(id);
              if (!card) return null;
              return (
                <img
                  key={id}
                  src={cardIconFor(card.color)}
                  alt={card.name}
                  title={card.name}
                  className="w-6 h-6 object-contain"
                />
              );
            })
          )}
        </div>

        {hasRedeployment && (
          <RedeploymentPanel
            deployment={deployment}
            onSwap={handleSwapSlots}
            disabled={myReady}
            color={myColor === 'black' ? 'b' : 'w'}
          />
        )}

        {error && <p className="text-danger text-sm text-center mb-4">{error}</p>}

        {/* Opponent status */}
        <div className="text-center text-sm text-text-muted mb-5">
          {opponentReady ? 'Opponent is ready.' : 'Opponent is still choosing...'}
        </div>

        {/* Actions */}
        <div className="space-y-3">
          {!myReady ? (
            <Button
              onClick={() => void handleReady()}
              className="w-full h-12 bg-card-green hover:bg-card-green/80"
            >
              <Check className="w-5 h-5 mr-2" />
              Ready ({selected.length}/{DECK_SIZE})
            </Button>
          ) : (
            <div className="flex items-center justify-center gap-2 py-3 text-card-green">
              <Loader2 className="w-5 h-5 animate-spin" />
              {bothDone ? 'Starting the game...' : 'Ready — waiting for opponent...'}
            </div>
          )}

          <Button variant="secondary" onClick={() => navigate('/lobby')} className="w-full">
            <X className="w-4 h-4 mr-2" />
            Leave
          </Button>
        </div>
      </div>
    </div>
  );
}

/**
 * The Redeployment arrangement editor: the eight back-rank cells, with the
 * fixed queen and king in the middle and the six outer slots swappable.
 * Tapping two slots trades their pieces; the multiset stays two of each.
 *
 * The pieces render as the board's own sprites, in the color the local
 * player will command, so the arrangement reads exactly like the board.
 */
function RedeploymentPanel({
  deployment,
  onSwap,
  disabled,
  color,
}: {
  deployment: RearrangedRole[];
  onSwap: (a: number, b: number) => void;
  disabled: boolean;
  /** The color of the local player's pieces, as a piece-code prefix. */
  color: 'w' | 'b';
}) {
  const [first, setFirst] = useState<number | null>(null);

  // Black sees the board rotated, so show h→a to match their board view.
  // The underlying cell indices remain file-anchored (a=0 … h=7).
  const cellOrder = color === 'b'
    ? [7, 6, 5, 4, 3, 2, 1, 0]
    : [0, 1, 2, 3, 4, 5, 6, 7];

  const handleCellTap = (cell: number) => {
    if (disabled) return;
    const slot = slotIndexForCell(cell);
    if (slot === null) return; // the fixed queen/king cells
    if (first === null) {
      setFirst(slot);
      return;
    }
    if (first === slot) {
      setFirst(null);
      return;
    }
    onSwap(first, slot);
    setFirst(null);
  };

  /** The piece code rendered in a given cell. */
  const cellPiece = (cell: number): string => {
    const c = color;
    if (cell === 3) return `${c}q`; // fixed queen on d
    if (cell === 4) return `${c}k`; // fixed king on e
    const slot = slotIndexForCell(cell)!;
    return `${c}${deployment[slot] === 'rook' ? 'r' : deployment[slot] === 'knight' ? 'n' : 'b'}`;
  };

  return (
    <div className="mb-6 rounded-lg border border-card-bronze/40 bg-card-bronze/5 p-3">
      <p className="text-xs font-medium text-card-bronze mb-2">
        Back-rank arrangement
      </p>
      <div className="grid grid-cols-8 gap-1">
        {cellOrder.map((cell) => {
          const file = FILE_LETTERS[cell];
          const slot = slotIndexForCell(cell);
          const fixed = slot === null;
          const isPicked = first !== null && slot === first;
          return (
            <button
              key={file}
              disabled={disabled || fixed}
              onClick={() => handleCellTap(cell)}
              className={`
                relative aspect-square rounded overflow-hidden transition-colors
                ${fixed
                  ? 'bg-surface-raised cursor-not-allowed'
                  : isPicked
                    ? 'bg-card-bronze/40 ring-2 ring-card-bronze ring-inset'
                    : 'bg-square-light hover:bg-square-dark'
                }
              `}
              aria-label={`file ${file}`}
            >
              <Piece piece={cellPiece(cell)} />
              <span className="absolute bottom-0 inset-x-0 bg-black/40 text-[9px] font-mono text-white/80 text-center leading-3">
                {file}
              </span>
            </button>
          );
        })}
      </div>
      <p className="text-[11px] text-text-muted mt-2">
        Tap two pieces to swap them. The queen and king stay put.
      </p>
    </div>
  );
}
