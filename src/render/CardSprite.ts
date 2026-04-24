import { Container, Graphics, Text } from 'pixi.js';
import type { Card, Suit } from '../engine/types';
import { CARD_H, CARD_W, PALETTE, PIXEL_SCALE } from './tokens';

const SUIT_GLYPH: Record<Suit, string> = {
  spades: '♠',
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
};

function suitColor(suit: Suit): string {
  return suit === 'hearts' || suit === 'diamonds' ? PALETTE.suitRed : PALETTE.suitBlack;
}

function drawFace(): Graphics {
  const g = new Graphics();
  g.rect(0, 0, CARD_W, CARD_H).fill(PALETTE.cardWhite);
  g.rect(0, 0, CARD_W, CARD_H).stroke({ color: PALETTE.cardBlack, width: 1, alignment: 1 });
  return g;
}

function drawBack(): Graphics {
  const g = new Graphics();
  g.rect(0, 0, CARD_W, CARD_H).fill(PALETTE.cardWhite);
  g.rect(0, 0, CARD_W, CARD_H).stroke({ color: PALETTE.cardBlack, width: 1, alignment: 1 });
  g.rect(3, 3, CARD_W - 6, CARD_H - 6).fill(PALETTE.accentBlue);
  for (let y = 7; y < CARD_H - 7; y += 6) {
    g.rect(7, y, CARD_W - 14, 2).fill(PALETTE.accentAmber);
  }
  return g;
}

export function createCardSprite(card: Card, faceDown = false): Container {
  const root = new Container();
  root.label = faceDown ? 'card-back' : `card-${card.id}`;

  if (faceDown) {
    root.addChild(drawBack());
    return root;
  }

  root.addChild(drawFace());

  const fill = suitColor(card.suit);

  // resolution: PIXEL_SCALE rasterizes text 3x so the root container's
  // .scale.set(PIXEL_SCALE) doesn't upscale a small bitmap → crisp glyphs.
  const rank = new Text({
    text: card.rank,
    style: { fontFamily: 'monospace', fontSize: 10, fill, fontWeight: 'bold' },
    resolution: PIXEL_SCALE,
  });
  rank.position.set(3, 2);
  root.addChild(rank);

  const cornerSuit = new Text({
    text: SUIT_GLYPH[card.suit],
    style: { fontFamily: 'monospace', fontSize: 12, fill },
    resolution: PIXEL_SCALE,
  });
  cornerSuit.position.set(3, 13);
  root.addChild(cornerSuit);

  const bigSuit = new Text({
    text: SUIT_GLYPH[card.suit],
    style: { fontFamily: 'monospace', fontSize: 26, fill },
    resolution: PIXEL_SCALE,
  });
  bigSuit.anchor.set(0.5);
  bigSuit.position.set(CARD_W / 2, CARD_H / 2 + 4);
  root.addChild(bigSuit);

  return root;
}
