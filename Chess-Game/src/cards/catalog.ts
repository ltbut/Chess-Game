/**
 * The Phase 2 card catalog.
 *
 * The catalog is pure data: it names the cards, their colors, their value
 * points and their descriptions, and it validates deck selections. It owns
 * no game logic — applying card effects is a later phase. Keeping the
 * catalog here means the 6-card pool can grow toward the full 41-card set
 * without touching the engine or the services.
 *
 * The pool is one card per color, so any deck of three is automatically
 * three different colors, as the GDD requires.
 */

/** The six card colors, by the layer of the game they affect. */
export type CardColor =
  | 'gold'
  | 'silver'
  | 'green'
  | 'blue'
  | 'bronze'
  | 'purple';

/** The rarity of a card, shown on the collection screen. */
export type CardRarity = 'Common' | 'Rare' | 'Epic' | 'Legendary';

/** A single stat line shown on the collection screen. */
export interface CardStat {
  label: string;
  value: string;
}

/** A card as it appears in the selection screen and the deck. */
export interface CardDefinition {
  /** The stable id stored in the deck, e.g. "tower". */
  id: string;
  /** The display name. */
  name: string;
  /** The card's color category. */
  color: CardColor;
  /** Value points from the GDD balance table (deck cap is 9). */
  points: number;
  /** A short description shown on the card tile. */
  description: string;
  /**
   * The sprite file (without color prefix and extension) that replaces the
   * transformed piece after the card's transformation applies, when one
   * exists. "tower" -> the-tower.png, "charmer" -> the-charmer.png.
   */
  transformedSprite?: string;
  /**
   * A card that applies at the pre-match selection stage instead of during
   * the game. "redeployment" means the side may reorder its back rank.
   */
  prepEffect?: 'redeployment';
  /** What the card acts on, e.g. "Quân", "Bàn cờ", "Hàng sau". */
  target?: string;
  /** The mana cost of playing the card. */
  mana?: number;
  /** The rarity tier of the card. */
  rarity?: CardRarity;
  /** The stat lines shown in the collection detail panel. */
  stats?: CardStat[];
  /** The numbered rules shown in the collection detail panel. */
  rules?: string[];
}

/** The six cards of the Phase 2 launch pool. */
export const CARD_CATALOG: readonly CardDefinition[] = [
  {
    id: 'tower',
    name: 'The Tower',
    color: 'gold',
    points: 3,
    description:
      'Biến 1 Xe thành pháo đài: không di chuyển, mỗi lần bắn tiêu diệt 1 quân địch trong bán kính 5x5, hồi chiêu 3 lượt.',
    transformedSprite: 'the-tower',
    target: 'Quân',
    mana: 4,
    rarity: 'Rare',
    stats: [
      { label: 'Quân cờ', value: 'Xe' },
      { label: 'Hiệu tục', value: '3 lượt' },
      { label: 'Hồi chiêu', value: '5 lượt' },
    ],
    rules: [
      'Chọn 1 Xe chưa biến đổi trước khi thi hành hiệu ứng để đổi thành Tháp.',
      'Nhiều vò tròn xung quanh Tháp không di chuyển được và đánh bắn trong bán kính 5x5.',
      'Tấn công kẻ địch ở trong bán kính 5x5 tiêu diệt 1 quân không phải Hoàng gia.',
    ],
  },
  {
    id: 'shadow-horseman',
    name: 'Shadow Horseman',
    color: 'gold',
    points: 0,
    description: 'A stealth card that will introduce hidden-piece tactics in a future release.',
    target: 'Mã',
    rarity: 'Legendary',
  },
  {
    id: 'soul-lantern',
    name: 'Soul Lantern',
    color: 'gold',
    points: 0,
    description: 'An upcoming card that will introduce soul-binding tactics in a future release.',
    target: 'Tượng',
    rarity: 'Legendary',
  },
  {
    id: 'charmer',
    name: 'The Charmer',
    color: 'silver',
    points: 3,
    description:
      'Biến 1 Tốt: thôi miên 1 quân địch trong bán kính 5x5 và điều khiển nó đi 1 nước thường, hồi chiêu 6 lượt.',
    transformedSprite: 'the-charmer',
    target: 'Quân',
    mana: 5,
    rarity: 'Epic',
    stats: [
      { label: 'Quân cờ', value: 'Tốt' },
      { label: 'Hiệu tục', value: '6 lượt' },
      { label: 'Hồi chiêu', value: '8 lượt' },
    ],
    rules: [
      'Chọn 1 Tốt chưa biến đổi trước khi thi hành hiệu ứng để đổi thành Quyến Rã.',
      'Quyến Rã có thể đi như một vua, bắt quân và chiếm ô xung quanh.',
      'Tấn công một quân địch trong bán kính 5x5 để điều khiển nó đi 1 nước thường.',
    ],
  },
  {
    id: 'the-spirit',
    name: 'The Spirit',
    color: 'silver',
    points: 3,
    description:
      'Biến 1 Tốt thành Hồn Ma: Hồn Ma di chuyển và bắt như Vua. Khi bắt quân địch (bao gồm Vua), quân bị bắt đổi phe và về trạng thái thường (quân đặc biệt mất kỹ năng). Hồn Ma biến mất sau khi bắt. Thẻ dùng một lần.',
    target: 'Quân',
    transformedSprite: 'the-spirit',
    stats: [
      { label: 'Quân cờ', value: 'Tốt' },
      { label: 'Di chuyển', value: 'Như Vua' },
      { label: 'Hiệu lực', value: '1 lần bắt tự động' },
    ],
    rules: [
      'Chọn 1 Tốt chưa biến đổi để biến thành Hồn Ma.',
      'Hồn Ma di chuyển và bắt quân như Vua (8 ô quanh).',
      'Khi Hồn Ma BẤT KỲ QUÂN ĐỈCH NÀO (bao gồm Vua), quân đó đổi phe và về trạng thái thường.',
      'Nếu bắt quân đặc biệt (Tháp, Quyến Rã, Hồn Ma khác), quân đó mất kỹ năng và trở về quân thường.',
      'Hồn Ma biến mất ngay sau khi bắt. Thẻ dùng một lần duy nhất mỗi ván đấu.',
      'Có hiệu lực từ nước đi thứ 6.',
    ],
  },
  {
    id: 'small-reinforcements',
    name: 'Small Reinforcements',
    color: 'green',
    points: 1,
    description:
      'Triệu hồi 1 Mã hoặc 1 Tượng vào 1 ô trống ở sân nhà khi đồng hồ của bạn còn dưới ngưỡng.',
    target: 'Quân',
    mana: 4,
    rarity: 'Common',
    stats: [
      { label: 'Quân cờ', value: 'Mã hoặc Tượng' },
      { label: 'Hiệu tục', value: '1 lượt' },
      { label: 'Hồi chiêu', value: 'Không dùng lại' },
    ],
    rules: [
      'Chọn 1 ô trống ở sân nhà để triệu hồi Mã hoặc Tượng vào ô đó.',
      'Chỉ dùng được khi đồng hồ của bạn còn dưới 5 phút.',
      'Thẻ dùng một lần duy nhất trong mỗi ván đấu.',
    ],
  },
  {
    id: 'abyss',
    name: 'The Abyss (Vực Thẳm)',
    color: 'blue',
    points: 2,
    description:
      'Biến 3 ô trống bất kỳ thành hố: quân không di chuyển hay triệu hồi vào được, bàn vẫn liên thông.',
  },
  {
    id: 'redeployment',
    name: 'Redeployment (Tái Bố Trí)',
    color: 'bronze',
    points: 2,
    description:
      'Sắp xếp lại 6 quân Xe, Mã, Tượng trên hàng sau theo ý muốn; Vua và Hậu giữ nguyên.',
    prepEffect: 'redeployment',
  },
  {
    id: 'major-conflict',
    name: 'Major Conflict',
    color: 'purple',
    points: 5,
    description:
      'Kết giới tối đa 5x5 giam các quân bên trong; chọn ô trung tâm, vùng bị cắt theo biên, tự tan sau tối đa 10 lượt.',
  },
];

/** How many cards a deck may hold. */
export const DECK_SIZE = 3;

/** Look up a card by its id. */
export function getCard(id: string): CardDefinition | undefined {
  return CARD_CATALOG.find((card) => card.id === id);
}

/**
 * Whether the given ids form a legal deck: at most three cards, no
 * duplicates, every id in the catalog, and no two cards of the same color
 * (the GDD rule that a deck always touches three different layers).
 */
export function isValidDeck(ids: readonly string[]): boolean {
  if (ids.length > DECK_SIZE) return false;
  const seen = new Set<string>();
  const colors = new Set<CardColor>();
  for (const id of ids) {
    const card = getCard(id);
    if (!card) return false;
    if (seen.has(id)) return false;
    if (colors.has(card.color)) return false;
    seen.add(id);
    colors.add(card.color);
  }
  return true;
}
