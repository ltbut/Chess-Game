import { useMemo, useState } from 'react';
import { BookOpen, History } from 'lucide-react';
import { CARD_CATALOG, type CardColor, type CardDefinition } from '../../cards/catalog';
import { CardArtwork } from '../../components/card/artwork/CardArtwork';
import { CardTemplate } from '../../components/card/CardTemplate';
import type { CardPreset } from '../../components/card/cardTheme';
import { AppTopBar } from '../../components/layout/AppTopBar';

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

export function CollectionScreen() {
  const [activeColor, setActiveColor] = useState<CardColor>('gold');
  const [selectedId, setSelectedId] = useState<string>(CARD_CATALOG[0]?.id ?? '');
  const cards = useMemo(() => CARD_CATALOG.filter((card) => card.color === activeColor), [activeColor]);
  const selected = CARD_CATALOG.find((card) => card.id === selectedId) ?? cards[0] ?? null;

  const selectColor = (color: CardColor) => {
    setActiveColor(color);
    const first = CARD_CATALOG.find((card) => card.color === color);
    if (first) setSelectedId(first.id);
  };

  return (
    <div className="min-h-screen bg-[#080f1f] bg-cover bg-center bg-fixed text-[#e8edf7]" style={{ backgroundImage: "linear-gradient(rgba(5, 12, 27, 0.82), rgba(5, 12, 27, 0.9)), url('/assets/lobby/bg.jpg')" }}>
      <AppTopBar />
      <main className="mx-auto max-w-6xl px-4 pb-10 pt-5 sm:px-6">
        <div className="mb-4 flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
          <div>
            <h1 className="flex items-center gap-2 font-serif text-xl font-bold text-[#f0e9dc] sm:text-2xl"><BookOpen className="h-5 w-5 text-amber-300" />Bách Khoa Thẻ Bài</h1>
            <p className="mt-1 text-[11px] text-slate-300">Tra cứu toàn bộ thẻ bài trong Chessard theo hệ phẩm chất và xem hướng dẫn sử dụng chi tiết.</p>
          </div>
          <span className="rounded-md border border-white/10 bg-[#111a2b]/80 px-3 py-2 text-[9px] text-sky-300">{CARD_CATALOG.length} Thẻ bài · {COLORS.length} Hệ</span>
        </div>

        <div className="mb-5 grid grid-cols-3 gap-1.5 rounded-lg border border-white/10 bg-[#111a2b]/80 p-1 sm:grid-cols-6">
          {COLORS.map((color) => (
            <button key={color.id} onClick={() => selectColor(color.id)} className={`rounded-md px-2 py-2 text-[10px] font-semibold transition ${activeColor === color.id ? `bg-white/15 ${colorText[color.id]} ${colorBorder[color.id]} border` : 'border border-transparent text-slate-400 hover:bg-white/5'}`}>
              <img src={`/assets/card-icon/${color.id}-card-icon.png`} alt="" className="mx-auto mb-1 h-5 w-5 object-contain" />
              {color.label}
            </button>
          ))}
        </div>

        <div className="grid gap-4 lg:grid-cols-[1.45fr_1fr]">
          <section>
            <div className="mb-3 flex items-center justify-between"><h2 className={`text-sm font-bold ${colorText[activeColor]}`}>Hệ {COLORS.find((color) => color.id === activeColor)?.label} — Thẻ bài</h2><span className="text-[9px] text-slate-400">{cards.length} thẻ bài</span></div>
            <div className="grid grid-cols-2 gap-3 bg-transparent sm:grid-cols-4">
              {cards.map((card) => <CollectionCard key={card.id} card={card} active={selected?.id === card.id} onClick={() => setSelectedId(card.id)} />)}
            </div>
          </section>

          <aside className="rounded-xl border border-white/10 bg-[#151e30]/80 p-4 shadow-xl shadow-black/20">
            {selected ? <CollectionDetails card={selected} /> : <p className="text-sm text-slate-400">Chưa có thẻ bài trong hệ này.</p>}
          </aside>
        </div>
      </main>
    </div>
  );
}

function cardTheme(color: CardColor): CardPreset | string {
  return color === 'bronze' ? '#B87333' : color;
}

function CollectionCard({ card, active, onClick }: { card: CardDefinition; active: boolean; onClick: () => void }) {
  const comingSoon = card.id === 'shadow-horseman' || card.id === 'soul-lantern';
  return (
    <div
      onClick={onClick}
      role="button"
      tabIndex={0}
      aria-label={`Xem ${card.name}`}
      onKeyDown={(event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          onClick();
        }
      }}
      className={`cursor-pointer outline-none focus-visible:ring-2 focus-visible:ring-amber-300 ${active ? 'drop-shadow-lg' : ''}`}
    >
      <div className="relative">
        <CardTemplate
          theme={cardTheme(card.color)}
          width="100%"
          animated={active}
          footer={card.name.replace(/^The /, '')}
        >
          <div className="flex h-full w-full items-center justify-center p-5">
            <CardArtwork card={card} className="h-auto w-[68%] drop-shadow-lg" />
          </div>
        </CardTemplate>
        {comingSoon && <span className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-amber-200/60 bg-[#111a2a]/90 px-3 py-1 text-[10px] font-bold uppercase tracking-widest text-amber-200 shadow-lg">Upcoming</span>}
      </div>
    </div>
  );
}

function CollectionDetails({ card }: { card: CardDefinition }) {
  return <div className="space-y-4"><div className="flex items-center gap-3"><div className={`flex h-12 w-12 items-center justify-center rounded-lg border bg-[#1d293d] ${colorBorder[card.color]}`}><CardArtwork card={card} className="h-9 w-9" /></div><div><p className={`text-[9px] font-bold uppercase ${colorText[card.color]}`}>{card.color} · {card.rarity ?? 'Card'}</p><h2 className="font-serif text-lg font-bold">{card.name}</h2></div></div><div className="grid grid-cols-3 gap-2">{(card.stats ?? [{ label: 'Đối tượng', value: card.target ?? 'Bàn cờ' }, { label: 'Mana', value: `${card.mana ?? card.points}` }, { label: 'Trạng thái', value: 'Sẵn sàng' }]).map((stat) => <div key={stat.label} className="rounded-md border border-white/5 bg-[#111a2a]/80 p-2"><p className="text-[8px] text-slate-500">{stat.label}</p><p className="mt-1 text-[10px] font-bold text-slate-200">{stat.value}</p></div>)}</div><div><h3 className={`mb-1 text-xs font-bold ${colorText[card.color]}`}>Hiệu ứng đặc biệt</h3><p className="text-[10px] leading-relaxed text-slate-300">{card.description}</p></div><div className="rounded-lg border border-white/5 bg-[#111a2a]/70 p-3"><h3 className="mb-2 flex items-center gap-2 text-xs font-bold text-sky-300"><History className="h-3.5 w-3.5" /> Cách sử dụng</h3><ol className="list-decimal space-y-1 pl-4 text-[9px] leading-relaxed text-slate-400">{(card.rules ?? ['Chọn thẻ trong thanh năng lực trước khi thực hiện nước đi.', 'Nhấp vào mục tiêu hợp lệ trên bàn cờ để kích hoạt hiệu ứng.', 'Theo dõi trạng thái thẻ và hồi chiêu sau khi sử dụng.']).map((rule) => <li key={rule}>{rule}</li>)}</ol></div></div>;
}
