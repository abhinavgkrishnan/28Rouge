import type { Container } from 'pixi.js';
import type { Card, SeatId } from '../engine/types';
import { createCardSprite } from './CardSprite';
import { CARD_H, CARD_W } from './tokens';

export interface LayoutHandOptions {
  onClick?: (cardId: string) => void;
  enabled?: (card: Card) => boolean;
}

// Lays out the hand into `target`. Positions are relative to target's origin
// (0, 0) — caller is responsible for placing `target` at the seat's center.
// player/partner fan horizontally; oppL/oppR stack vertically.
export function layoutHand(
  target: Container,
  cards: readonly Card[],
  seat: SeatId,
  faceDown: boolean,
  options: LayoutHandOptions = {},
): void {
  target.removeChildren();
  if (cards.length === 0) return;

  const attachInteractivity = (sprite: ReturnType<typeof createCardSprite>, card: Card): void => {
    if (options.onClick === undefined || faceDown) return;
    const on = options.enabled === undefined || options.enabled(card);
    sprite.eventMode = on ? 'static' : 'none';
    sprite.cursor = on ? 'pointer' : 'default';
    sprite.alpha = on ? 1 : 0.85;
    if (on) {
      sprite.on('pointerdown', () => options.onClick!(card.id));
    }
  };

  if (seat === 'player' || seat === 'partner') {
    const spacing = Math.min(CARD_W - 4, 22);
    const totalW = CARD_W + (cards.length - 1) * spacing;
    const startX = -totalW / 2;
    for (let i = 0; i < cards.length; i++) {
      const card = cards[i]!;
      const sprite = createCardSprite(card, faceDown);
      sprite.position.set(startX + i * spacing, -CARD_H / 2);
      attachInteractivity(sprite, card);
      target.addChild(sprite);
    }
    return;
  }

  const spacing = 10;
  const totalH = CARD_H + (cards.length - 1) * spacing;
  const startY = -totalH / 2;
  for (let i = 0; i < cards.length; i++) {
    const card = cards[i]!;
    const sprite = createCardSprite(card, faceDown);
    sprite.position.set(-CARD_W / 2, startY + i * spacing);
    attachInteractivity(sprite, card);
    target.addChild(sprite);
  }
}
