import type { Card, Rank, Suit } from '../../engine/types';

const SUITS: readonly Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
const RANKS: readonly Rank[] = ['A', 'K', 'Q', 'J', '10', '9', '8', '7'];

const SUIT_GLYPH: Record<Suit, string> = {
  spades: 's',
  hearts: 'h',
  diamonds: 'd',
  clubs: 'c',
};

function buildStandard28(): readonly Card[] {
  const out: Card[] = [];
  for (const suit of SUITS) {
    for (const rank of RANKS) {
      out.push({ id: `${SUIT_GLYPH[suit]}-${rank}`, suit, rank });
    }
  }
  return out;
}

export const STANDARD_28_DECK: readonly Card[] = buildStandard28();
