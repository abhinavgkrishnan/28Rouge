import type { Container } from 'pixi.js';
import type { SeatId, Trick } from '../engine/types';
import { createCardSprite } from './CardSprite';
import { CARD_H, CARD_W } from './tokens';

// Offset (relative to target's origin) at which each seat's card sits within
// the trick area. Offsets are larger than CARD_W/2 and CARD_H/2 respectively
// so the four trick cards form a clean + without overlap on adjacent edges.
const SEAT_OFFSET: Record<SeatId, { x: number; y: number }> = {
  player: { x: 0, y: CARD_H * 0.55 },
  partner: { x: 0, y: -CARD_H * 0.55 },
  oppL: { x: -CARD_W * 1.15, y: 0 },
  oppR: { x: CARD_W * 1.15, y: 0 },
};

export function layoutTrick(target: Container, trick: Trick | null): void {
  target.removeChildren();
  if (trick === null) return;
  for (const p of trick.plays) {
    const sprite = createCardSprite(p.card, false);
    const offset = SEAT_OFFSET[p.seat];
    sprite.position.set(offset.x - CARD_W / 2, offset.y - CARD_H / 2);
    target.addChild(sprite);
  }
}
