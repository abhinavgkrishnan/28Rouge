import { describe, expect, it } from 'vitest';
import type { Archetype } from '../content/archetype';
import { STANDARD_28_DECK } from '../content/decks/standard28';
import { BASIC } from '../content/opponents/basic';
import { STEADY } from '../content/partners/steady';
import {
  buildBiddingCtx,
  buildPlayCtx,
  buildTrumpSetCtx,
  initial,
  reduce,
} from '../engine';
import { cardPoints, createRng, shuffle } from '../engine/deck';
import type { GameState, Rank, SeatId, Suit } from '../engine/types';

describe('standard28 deck', () => {
  it('has 32 cards', () => {
    expect(STANDARD_28_DECK).toHaveLength(32);
  });

  it('has all unique stable ids', () => {
    const ids = new Set(STANDARD_28_DECK.map((c) => c.id));
    expect(ids.size).toBe(32);
  });

  it('has exactly 8 cards per suit', () => {
    const suits: readonly Suit[] = ['spades', 'hearts', 'diamonds', 'clubs'];
    for (const suit of suits) {
      expect(STANDARD_28_DECK.filter((c) => c.suit === suit)).toHaveLength(8);
    }
  });

  it('has exactly 4 cards per rank', () => {
    const ranks: readonly Rank[] = ['A', 'K', 'Q', 'J', '10', '9', '8', '7'];
    for (const rank of ranks) {
      expect(STANDARD_28_DECK.filter((c) => c.rank === rank)).toHaveLength(4);
    }
  });
});

describe('point values', () => {
  const mk = (rank: Rank) => ({ id: 'x', suit: 'spades' as const, rank });

  it('J=3, 9=2, A=1, 10=1', () => {
    expect(cardPoints(mk('J'))).toBe(3);
    expect(cardPoints(mk('9'))).toBe(2);
    expect(cardPoints(mk('A'))).toBe(1);
    expect(cardPoints(mk('10'))).toBe(1);
  });

  it('K, Q, 8, 7 = 0', () => {
    for (const rank of ['K', 'Q', '8', '7'] as const) {
      expect(cardPoints(mk(rank))).toBe(0);
    }
  });

  it('full deck sums to 28', () => {
    const total = STANDARD_28_DECK.reduce((s, c) => s + cardPoints(c), 0);
    expect(total).toBe(28);
  });
});

describe('seeded shuffle', () => {
  it('is deterministic for the same seed', () => {
    const a = shuffle(STANDARD_28_DECK, createRng('alpha'));
    const b = shuffle(STANDARD_28_DECK, createRng('alpha'));
    expect(a.map((c) => c.id)).toEqual(b.map((c) => c.id));
  });

  it('differs across seeds', () => {
    const a = shuffle(STANDARD_28_DECK, createRng('alpha'));
    const b = shuffle(STANDARD_28_DECK, createRng('beta'));
    expect(a.map((c) => c.id)).not.toEqual(b.map((c) => c.id));
  });

  it('does not mutate the input', () => {
    const input = [...STANDARD_28_DECK];
    const before = input.map((c) => c.id);
    shuffle(input, createRng('mutate-check'));
    expect(input.map((c) => c.id)).toEqual(before);
  });

  it('preserves the multiset of cards', () => {
    const shuffled = shuffle(STANDARD_28_DECK, createRng('replay'));
    expect(shuffled).toHaveLength(32);
    const shuffledIds = new Set(shuffled.map((c) => c.id));
    expect(shuffledIds.size).toBe(32);
    for (const c of STANDARD_28_DECK) expect(shuffledIds.has(c.id)).toBe(true);
  });

  it('advancing the same rng twice produces two different orderings', () => {
    const rng = createRng('sequential');
    const first = shuffle(STANDARD_28_DECK, rng);
    const second = shuffle(STANDARD_28_DECK, rng);
    expect(first.map((c) => c.id)).not.toEqual(second.map((c) => c.id));
  });
});

// ---- full-round deterministic replay ----

// Assigns an archetype to each non-human seat. The "player" seat is driven by
// STEADY here too so the whole round is deterministic and reproducible from
// just the seed.
function archeFor(seat: SeatId): Archetype {
  return seat === 'oppL' || seat === 'oppR' ? BASIC : STEADY;
}

function simulateRound(seed: string): GameState {
  let s = reduce(initial(seed), { type: 'DEAL', seed });

  while (s.phase === 'bidding') {
    const seat = s.turn!;
    const a = archeFor(seat);
    const decision = a.decideBid(buildBiddingCtx(s, seat));
    s =
      decision === 'pass'
        ? reduce(s, { type: 'PASS_BID', seat })
        : reduce(s, { type: 'PLACE_BID', seat, bid: decision });
  }

  if (s.phase === 'awaitingTrumpSet') {
    const winner = s.bid.winningBidder!;
    const suit = archeFor(winner).decideTrumpSuit(buildTrumpSetCtx(s, winner));
    s = reduce(s, { type: 'SET_TRUMP', seat: winner, suit });
  }

  while (s.phase === 'playing') {
    if (s.currentTrick !== null && s.currentTrick.plays.length === 4) {
      s = reduce(s, { type: 'RESOLVE_TRICK' });
      if (s.tricks.length === 8) s = reduce(s, { type: 'END_ROUND' });
      continue;
    }
    const seat = s.turn!;
    const card = archeFor(seat).decidePlay(buildPlayCtx(s, seat));
    s = reduce(s, { type: 'PLAY_CARD', seat, cardId: card.id });
  }

  return s;
}

describe('full-round deterministic replay', () => {
  it('reaches roundEnd with a populated roundResult', () => {
    const s = simulateRound('round-alpha');
    expect(s.phase).toBe('roundEnd');
    expect(s.tricks).toHaveLength(8);
    expect(s.roundResult).not.toBeNull();
    expect(s.scores.us + s.scores.them).toBe(28);
  });

  it('same seed + same archetype decisions → identical final state', () => {
    const a = simulateRound('replay-42');
    const b = simulateRound('replay-42');
    expect(a).toEqual(b);
  });

  it('different seeds produce different rounds', () => {
    const a = simulateRound('replay-X');
    const b = simulateRound('replay-Y');
    expect(a.initialHands).not.toEqual(b.initialHands);
  });

  it('winner of bid plays the first trick', () => {
    const s = simulateRound('lead-check');
    expect(s.tricks[0]!.leader).toBe(s.bid.winningBidder);
  });

  it('total points captured equals 28 across both teams', () => {
    const s = simulateRound('totals');
    expect(s.scores.us + s.scores.them).toBe(28);
  });

  it('scores match cumulative captured-trick points after every RESOLVE_TRICK', () => {
    const seed = 'mid-score';
    let s = reduce(initial(seed), { type: 'DEAL', seed });
    while (s.phase === 'bidding') {
      const seat = s.turn!;
      const a = archeFor(seat);
      const d = a.decideBid(buildBiddingCtx(s, seat));
      s =
        d === 'pass'
          ? reduce(s, { type: 'PASS_BID', seat })
          : reduce(s, { type: 'PLACE_BID', seat, bid: d });
    }
    if (s.phase === 'awaitingTrumpSet') {
      const w = s.bid.winningBidder!;
      const suit = archeFor(w).decideTrumpSuit(buildTrumpSetCtx(s, w));
      s = reduce(s, { type: 'SET_TRUMP', seat: w, suit });
    }
    while (s.phase === 'playing') {
      if (s.currentTrick !== null && s.currentTrick.plays.length === 4) {
        s = reduce(s, { type: 'RESOLVE_TRICK' });
        const cumulative = s.tricks.reduce((sum, t) => sum + t.pointsCaptured, 0);
        expect(s.scores.us + s.scores.them).toBe(cumulative);
        if (s.tricks.length === 8) s = reduce(s, { type: 'END_ROUND' });
        continue;
      }
      const seat = s.turn!;
      const card = archeFor(seat).decidePlay(buildPlayCtx(s, seat));
      s = reduce(s, { type: 'PLAY_CARD', seat, cardId: card.id });
    }
    expect(s.scores.us + s.scores.them).toBe(28);
  });
});
