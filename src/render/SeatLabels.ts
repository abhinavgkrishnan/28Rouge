import type { Container } from 'pixi.js';
import { Graphics, Text } from 'pixi.js';
import type { GameState, SeatId } from '../engine/types';
import { PALETTE, PIXEL_SCALE, STAGE_W } from './tokens';

const NAMES: Record<SeatId, string> = {
  player: 'YOU',
  partner: 'PARTNER',
  oppL: 'OPP L',
  oppR: 'OPP R',
};

export interface LabelPositions {
  player: { x: number; y: number };
  partner: { x: number; y: number };
  oppL: { x: number; y: number };
  oppR: { x: number; y: number };
}

function label(text: string, color: string, weight: 'normal' | 'bold' = 'normal'): Text {
  return new Text({
    text,
    style: { fontFamily: 'monospace', fontSize: 10, fill: color, fontWeight: weight },
    resolution: PIXEL_SCALE,
  });
}

function chip(value: string): Container {
  const g = new Graphics();
  g.rect(-10, -7, 20, 14).fill(PALETTE.accentAmber);
  g.rect(-10, -7, 20, 14).stroke({ color: PALETTE.cardBlack, width: 1, alignment: 1 });
  const t = label(value, PALETTE.bgDark, 'bold');
  t.anchor.set(0.5);
  g.addChild(t);
  return g;
}

export function layoutLabels(
  target: Container,
  state: GameState,
  positions: LabelPositions,
): void {
  target.removeChildren();

  for (const seat of ['player', 'partner', 'oppL', 'oppR'] as const) {
    const name = label(NAMES[seat], PALETTE.cardWhite, 'bold');
    name.anchor.set(0.5, 0);
    name.position.set(positions[seat].x, positions[seat].y);
    target.addChild(name);

    // Show chips that communicate *current* information:
    // during bidding — each seat's bid-so-far or "pass";
    // afterwards — only the winning bidder's number.
    const chipValue =
      state.phase === 'bidding'
        ? state.bid.passes.includes(seat)
          ? '—'
          : state.bid.currentBidder === seat && state.bid.currentBid !== null
          ? String(state.bid.currentBid)
          : null
        : state.bid.winningBidder === seat && state.bid.winningBid !== null
        ? String(state.bid.winningBid)
        : null;

    if (chipValue !== null) {
      const c = chip(chipValue);
      c.position.set(positions[seat].x, positions[seat].y + 14);
      target.addChild(c);
    }
  }

  const headerText =
    state.phase === 'bidding'
      ? 'BIDDING'
      : state.phase === 'awaitingTrumpSet'
      ? 'SET TRUMP'
      : state.phase === 'playing'
      ? `PLAYING · TRICK ${state.tricks.length + 1}/8`
      : state.phase === 'roundEnd'
      ? 'ROUND END'
      : 'DEALING';
  const header = label(headerText, PALETTE.highlight, 'bold');
  header.position.set(6, 4);
  target.addChild(header);

  const scores = label(
    `US ${state.scores.us}   THEM ${state.scores.them}`,
    PALETTE.cardWhite,
  );
  scores.position.set(6, 16);
  target.addChild(scores);

  if (state.trump.suit !== null && state.trump.revealed) {
    const trumpGlyph = { spades: '♠', hearts: '♥', diamonds: '♦', clubs: '♣' }[state.trump.suit];
    const trumpLabel = label(`TRUMP ${trumpGlyph}`, PALETTE.highlight, 'bold');
    trumpLabel.anchor.set(1, 0);
    trumpLabel.position.set(STAGE_W - 6, 4);
    target.addChild(trumpLabel);
  } else if (state.trump.suit !== null) {
    const hidden = label('TRUMP ?', PALETTE.cardWhite);
    hidden.anchor.set(1, 0);
    hidden.position.set(STAGE_W - 6, 4);
    target.addChild(hidden);
  }
}
