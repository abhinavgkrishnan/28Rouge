export const PALETTE = {
  cardWhite: '#f4ebd0',
  cardBlack: '#1a1410',
  suitRed: '#b33a2a',
  suitBlack: '#1a1410',
  accentAmber: '#e8a23a',
  accentBlue: '#3a6ea8',
  bgDark: '#2a2420',
  bgFelt: '#3d5a4a',
  highlight: '#f4d35e',
} as const;

// Mutable so we can pick the largest integer scale that fits the viewport at
// boot time. Importers see live updates because ES module bindings are live.
// All text + container scaling uses this value, so once configured every
// "design pixel" maps to exactly N device pixels — no CSS-time interpolation.
export let PIXEL_SCALE = 4;
export const CARD_W = 48;
export const CARD_H = 64;

// Base stage dimensions (pre-PIXEL_SCALE). 320 tall gives room for the YOU
// label + bid chip below the player's hand without clipping the canvas.
export const STAGE_W = 480;
export const STAGE_H = 320;

export function setPixelScale(scale: number): void {
  PIXEL_SCALE = scale;
}

// Picks the largest integer scale that lets STAGE_W×STAGE_H fit the current
// viewport (after reserving room for body padding and the chrome row).
export function computeOptimalScale(): number {
  const reservedH = 110;
  const reservedW = 24;
  const availH = window.innerHeight - reservedH;
  const availW = window.innerWidth - reservedW;
  const byW = Math.floor(availW / STAGE_W);
  const byH = Math.floor(availH / STAGE_H);
  return Math.max(2, Math.min(byW, byH));
}

const kebab = (s: string): string => s.replace(/[A-Z]/g, (m) => '-' + m.toLowerCase());

export function applyPaletteToCss(root: HTMLElement = document.documentElement): void {
  for (const [key, value] of Object.entries(PALETTE)) {
    root.style.setProperty(`--palette-${kebab(key)}`, value);
  }
  root.style.setProperty('--pixel-scale', String(PIXEL_SCALE));
  root.style.setProperty('--card-w', `${CARD_W}px`);
  root.style.setProperty('--card-h', `${CARD_H}px`);
  root.style.setProperty('--stage-w', `${STAGE_W * PIXEL_SCALE}px`);
  root.style.setProperty('--stage-h', `${STAGE_H * PIXEL_SCALE}px`);
}
