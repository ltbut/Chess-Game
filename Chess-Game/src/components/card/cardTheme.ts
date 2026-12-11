/* ------------------------------------------------------------------ */
/*  THEME                                                              */
/* ------------------------------------------------------------------ */

export interface CardTheme {
  background: string; // nền ngoài cùng (viền tối)
  inset: string; // nền tối nằm giữa khung và ô nội dung
  outline: string; // nét viền đen/đậm quanh các chi tiết
  frameDark: string;
  frame: string;
  frameLight: string;
  highlight: string; // đường bóng loáng trên khung
  trim: string; // viền kim loại quanh gem & bảng tên
  gem: string;
  gemLight: string;
  panelEdge: string; // mép ô nội dung
  panelCenter: string; // giữa ô nội dung
  nameplateText: string;
}

/** Tạo cả bộ màu từ 1 màu gốc (hex). Truyền saturation để ép về xám (silver). */
export function createTheme(baseHex: string, opts?: { saturation?: number }): CardTheme {
  const { h, s: s0 } = hexToHsl(baseHex);
  const s = opts?.saturation ?? s0;
  const c = (sat: number, l: number) => `hsl(${h} ${Math.round(sat)}% ${l}%)`;
  return {
    background: c(s * 0.6, 8),
    inset: c(s * 0.7, 10),
    outline: c(s * 0.7, 6),
    frameDark: c(s, 28),
    frame: c(s, 45),
    frameLight: c(s, 65),
    highlight: c(s, 88),
    trim: c(Math.min(s, 25), 80),
    gem: c(s, 52),
    gemLight: c(s, 82),
    panelEdge: c(s * 0.8, 93),
    panelCenter: c(s * 0.6, 98),
    nameplateText: c(s * 0.3, 96),
  };
}

export const CARD_PRESETS = {
  purple: createTheme("#8e5bd0"),
  blue: createTheme("#2f7fd0"),
  silver: createTheme("#9a9a9a", { saturation: 0 }),
  gold: createTheme("#d4a017"),
  red: createTheme("#cf3a3a"),
  green: createTheme("#2fa86b"),
} satisfies Record<string, CardTheme>;

export type CardPreset = keyof typeof CARD_PRESETS;

function hexToHsl(hex: string) {
  let h = hex.replace("#", "");
  if (h.length === 3) h = h.split("").map((x) => x + x).join("");
  const r = parseInt(h.slice(0, 2), 16) / 255;
  const g = parseInt(h.slice(2, 4), 16) / 255;
  const b = parseInt(h.slice(4, 6), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  let hue = 0;
  let sat = 0;
  if (d !== 0) {
    sat = d / (1 - Math.abs(2 * l - 1));
    if (max === r) hue = ((g - b) / d) % 6;
    else if (max === g) hue = (b - r) / d + 2;
    else hue = (r - g) / d + 4;
    hue = Math.round(hue * 60);
    if (hue < 0) hue += 360;
  }
  return { h: hue, s: sat * 100, l: l * 100 };
}