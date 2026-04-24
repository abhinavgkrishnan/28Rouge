import { cardPoints } from '../engine/deck';
import { RANK_ORDER } from '../engine/rules';
import type { Card, Suit } from '../engine/types';

const SUITS: readonly Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];

// Lowest by (points, rank) — first minimize points given away, then rank.
// Throws on empty input; callers must ensure non-empty candidate lists.
export function pickLowest(cards: readonly Card[]): Card {
  if (cards.length === 0) {
    throw new Error('pickLowest: empty input');
  }
  let best = cards[0]!;
  for (let i = 1; i < cards.length; i++) {
    const c = cards[i]!;
    const cp = cardPoints(c);
    const bp = cardPoints(best);
    if (cp < bp || (cp === bp && RANK_ORDER[c.rank] < RANK_ORDER[best.rank])) {
      best = c;
    }
  }
  return best;
}

export interface SuitStats {
  count: number;
  points: number;
}

export function suitStats(hand: readonly Card[]): Record<Suit, SuitStats> {
  const out: Record<Suit, SuitStats> = {
    spades: { count: 0, points: 0 },
    hearts: { count: 0, points: 0 },
    diamonds: { count: 0, points: 0 },
    clubs: { count: 0, points: 0 },
  };
  for (const c of hand) {
    out[c.suit].count += 1;
    out[c.suit].points += cardPoints(c);
  }
  return out;
}

// Longest suit by count; ties broken by total point value.
// Deterministic across all four suits — iteration order is fixed.
export function longestSuit(hand: readonly Card[]): Suit {
  const stats = suitStats(hand);
  let bestSuit: Suit = SUITS[0]!;
  let best = stats[bestSuit];
  for (let i = 1; i < SUITS.length; i++) {
    const s = SUITS[i]!;
    const st = stats[s];
    if (st.count > best.count || (st.count === best.count && st.points > best.points)) {
      bestSuit = s;
      best = st;
    }
  }
  return bestSuit;
}

export function pointCount(hand: readonly Card[]): number {
  let n = 0;
  for (const c of hand) if (cardPoints(c) > 0) n += 1;
  return n;
}
