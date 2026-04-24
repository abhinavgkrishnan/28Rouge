import { describe, expect, it } from 'vitest';
import type { BiddingCtx, PlayCtx } from '../content/archetype';
import { BASIC } from '../content/opponents/basic';
import { STEADY } from '../content/partners/steady';
import { buildBiddingCtx, initial, reduce } from '../engine';
import type { Card, Rank, Suit } from '../engine/types';

const cid = (suit: Suit, rank: Rank): Card => ({
  id: `${suit[0]}-${rank}`,
  suit,
  rank,
});

function bidsFrom(min: number | null): readonly number[] {
  if (min === null) return [];
  const out: number[] = [];
  for (let b = min; b <= 28; b++) out.push(b);
  return out;
}

function freshCtx(overrides: Partial<BiddingCtx> & { hand: readonly Card[] }): BiddingCtx {
  const base: BiddingCtx = {
    seat: 'partner',
    team: 'us',
    partner: 'player',
    hand: overrides.hand,
    currentBid: null,
    currentBidder: null,
    passes: [],
    minLegalBid: 14,
    legalBids: bidsFrom(14),
  };
  const merged: BiddingCtx = { ...base, ...overrides };
  // If the test overrode minLegalBid but not legalBids, derive one from the other.
  if (overrides.minLegalBid !== undefined && overrides.legalBids === undefined) {
    merged.legalBids = bidsFrom(overrides.minLegalBid);
  }
  return merged;
}

// Convenient hands by point-card count.
const NOPOINT = [cid('spades', 'K'), cid('spades', 'Q'), cid('hearts', '8'), cid('clubs', '7')];
const ONEPOINT = [cid('spades', 'A'), cid('spades', 'K'), cid('hearts', '8'), cid('clubs', '7')];
const TWOPOINT = [cid('spades', 'J'), cid('hearts', '9'), cid('diamonds', 'K'), cid('clubs', '7')];
const THREEPOINT = [cid('spades', 'J'), cid('hearts', '9'), cid('diamonds', 'A'), cid('clubs', '7')];
const FOURPOINT = [cid('spades', 'J'), cid('hearts', '9'), cid('diamonds', 'A'), cid('clubs', '10')];

describe('STEADY.decideBid', () => {
  it('passes with <2 point cards', () => {
    expect(STEADY.decideBid(freshCtx({ hand: NOPOINT }))).toBe('pass');
    expect(STEADY.decideBid(freshCtx({ hand: ONEPOINT }))).toBe('pass');
  });

  it('bids 14 with exactly 2 point cards', () => {
    expect(STEADY.decideBid(freshCtx({ hand: TWOPOINT }))).toBe(14);
  });

  it('bid value = 14 + (points − 2), capped at 19', () => {
    const big = [cid('spades', 'J'), cid('hearts', 'J'), cid('diamonds', 'J'), cid('clubs', 'J')];
    expect(STEADY.decideBid(freshCtx({ hand: big }))).toBe(16); // n=4
  });

  it('never tier-jumps — passes when legal bid requires tier 1+', () => {
    const ctx = freshCtx({
      hand: FOURPOINT,
      currentBid: 19,
      currentBidder: 'oppL',
      minLegalBid: 20,
    });
    expect(STEADY.decideBid(ctx)).toBe('pass');
  });

  it('passes when partner already bid (tier jump required)', () => {
    // partner (player) bid 15 — tier 0; steady (partner seat) would need ≥20.
    const ctx = freshCtx({
      hand: FOURPOINT,
      currentBid: 15,
      currentBidder: 'player',
      minLegalBid: 20,
    });
    expect(STEADY.decideBid(ctx)).toBe('pass');
  });

  it('raises to minLegalBid when desired is below it but still ≤19', () => {
    // desired = 14 (TWOPOINT), minLegalBid = 17 → bid 17.
    const ctx = freshCtx({
      hand: TWOPOINT,
      currentBid: 16,
      currentBidder: 'oppL',
      minLegalBid: 17,
    });
    expect(STEADY.decideBid(ctx)).toBe(17);
  });
});

describe('BASIC.decideBid', () => {
  it('passes with <3 point cards', () => {
    expect(BASIC.decideBid(freshCtx({ seat: 'oppL', team: 'them', partner: 'oppR', hand: NOPOINT }))).toBe('pass');
    expect(BASIC.decideBid(freshCtx({ seat: 'oppL', team: 'them', partner: 'oppR', hand: TWOPOINT }))).toBe('pass');
  });

  it('bids 14 with exactly 3 point cards (fresh auction)', () => {
    expect(BASIC.decideBid(freshCtx({ seat: 'oppL', team: 'them', partner: 'oppR', hand: THREEPOINT }))).toBe(14);
  });

  it('bid value = 14 + (points − 3), capped at 22', () => {
    const fat = [
      cid('spades', 'J'), cid('spades', '9'), cid('spades', 'A'), cid('spades', '10'),
      cid('hearts', 'J'), cid('hearts', '9'), cid('hearts', 'A'), cid('hearts', '10'),
    ];
    // n=8 → 14+5=19, under cap.
    expect(BASIC.decideBid(freshCtx({ seat: 'oppL', team: 'them', partner: 'oppR', hand: fat }))).toBe(19);
  });

  it('tier-raises into tier 1 when legality demands it', () => {
    const ctx = freshCtx({
      seat: 'oppL',
      team: 'them',
      partner: 'oppR',
      hand: THREEPOINT,
      currentBid: 19,
      currentBidder: 'player',
      minLegalBid: 20,
    });
    expect(BASIC.decideBid(ctx)).toBe(20);
  });

  it('passes when minLegalBid exceeds effective ceiling of 23', () => {
    const ctx = freshCtx({
      seat: 'oppL',
      team: 'them',
      partner: 'oppR',
      hand: FOURPOINT,
      currentBid: 23,
      currentBidder: 'player',
      minLegalBid: 24,
    });
    expect(BASIC.decideBid(ctx)).toBe('pass');
  });
});

function trumpCtx(hand: Card[]) {
  const legalSuits = [...new Set(hand.map((c) => c.suit))];
  return { seat: 'partner' as const, team: 'us' as const, hand, winningBid: 14, legalSuits };
}

describe('STEADY.decideTrumpSuit', () => {
  it('picks the longest suit', () => {
    const hand = [
      cid('spades', 'A'), cid('spades', 'K'), cid('spades', '9'),
      cid('hearts', 'J'),
      cid('diamonds', 'Q'),
      cid('clubs', '7'), cid('clubs', '8'), cid('clubs', 'J'),
    ];
    // spades and clubs both 3-count; clubs has J(3)+8+7=3 pts, spades has A(1)+K(0)+9(2)=3. Tie.
    // Iteration order is spades→hearts→diamonds→clubs; tie prefers later-scanned only if strictly greater.
    // So we expect spades.
    expect(STEADY.decideTrumpSuit(trumpCtx(hand))).toBe('spades');
  });

  it('breaks ties by total point value (strictly greater)', () => {
    const hand = [
      cid('spades', 'K'), cid('spades', 'Q'),            // 2 cards, 0 pts
      cid('hearts', 'J'), cid('hearts', '9'),            // 2 cards, 5 pts
      cid('diamonds', '7'), cid('diamonds', '8'),
      cid('clubs', '7'), cid('clubs', '8'),
    ];
    expect(STEADY.decideTrumpSuit(trumpCtx(hand))).toBe('hearts');
  });
});

describe('buildBiddingCtx info-hiding', () => {
  it("exposes only the seat's own hand plus public bid state", () => {
    const state = reduce(initial('info-hide'), { type: 'DEAL', seed: 'info-hide' });
    const ctx = buildBiddingCtx(state, 'player');
    expect(ctx.hand).toEqual(state.hands.player);
    // type-level check: ctx has no field mapping to other seats' hands.
    expect(Object.keys(ctx)).not.toContain('hands');
    expect(ctx.team).toBe('us');
    expect(ctx.partner).toBe('partner');
    expect(ctx.minLegalBid).toBe(14);
  });
});

// ---- archetype decidePlay legality (regression for the OPP L hang) ----

function playCtxFor(legal: Card[], hand: Card[], overrides: Partial<PlayCtx> = {}): PlayCtx {
  return {
    seat: 'oppL',
    team: 'them',
    hand,
    legalCards: legal,
    currentTrick: {
      leader: 'player',
      plays: [{ seat: 'player', card: cid('spades', '8') }],
      ledSuit: 'spades',
    },
    tricksSoFar: [],
    trumpRevealed: true,
    trumpSuit: 'hearts',
    bidWinner: 'player',
    isBidWinner: false,
    ...overrides,
  };
}

describe('archetype.decidePlay always returns a legal card', () => {
  it('BASIC returns a trump when forced-trump rule restricts legalCards to trump', () => {
    const hand = [cid('clubs', '8'), cid('diamonds', 'A'), cid('hearts', 'K'), cid('hearts', '9')];
    const legal = [cid('hearts', 'K'), cid('hearts', '9')];
    const played = BASIC.decidePlay(playCtxFor(legal, hand));
    expect(legal.some((c) => c.id === played.id)).toBe(true);
  });

  it('BASIC returns a legal card when concealed-trump-lead forces non-trump only', () => {
    const hand = [cid('hearts', 'A'), cid('clubs', 'K'), cid('spades', '7'), cid('diamonds', '9')];
    const legal = [cid('clubs', 'K'), cid('spades', '7'), cid('diamonds', '9')];
    const ctx = playCtxFor(legal, hand, {
      currentTrick: { leader: 'oppL', plays: [], ledSuit: null },
      isBidWinner: true,
      bidWinner: 'oppL',
      trumpRevealed: false,
      trumpSuit: 'hearts',
    });
    const played = BASIC.decidePlay(ctx);
    expect(legal.some((c) => c.id === played.id)).toBe(true);
    expect(played.suit).not.toBe('hearts');
  });

  it('STEADY returns a trump when forced-trump rule restricts legalCards to trump', () => {
    const hand = [cid('clubs', '8'), cid('hearts', '9')];
    const legal = [cid('hearts', '9')];
    const played = STEADY.decidePlay(
      playCtxFor(legal, hand, {
        seat: 'partner',
        team: 'us',
        currentTrick: {
          leader: 'oppL',
          plays: [{ seat: 'oppL', card: cid('clubs', '7') }],
          ledSuit: 'clubs',
        },
      }),
    );
    expect(played.id).toBe('h-9');
  });
});

describe('archetype.decideBid always returns pass or a value in legalBids', () => {
  it('STEADY picks from legalBids (tier-raise case)', () => {
    // Opponent bid 16; steady's legal opening bids start at 17.
    const ctx = freshCtx({
      hand: [cid('spades', 'J'), cid('hearts', '9'), cid('diamonds', 'A'), cid('clubs', '10')],
      currentBid: 16,
      currentBidder: 'oppL',
      minLegalBid: 17,
    });
    const bid = STEADY.decideBid(ctx);
    expect(bid === 'pass' || ctx.legalBids.includes(bid as number)).toBe(true);
  });

  it('BASIC picks from legalBids (tier-raise case)', () => {
    const ctx = freshCtx({
      seat: 'oppL',
      team: 'them',
      partner: 'oppR',
      hand: [cid('spades', 'J'), cid('hearts', '9'), cid('diamonds', 'A'), cid('clubs', '10')],
      currentBid: 19,
      currentBidder: 'player',
      minLegalBid: 20,
    });
    const bid = BASIC.decideBid(ctx);
    expect(bid === 'pass' || ctx.legalBids.includes(bid as number)).toBe(true);
  });
});
