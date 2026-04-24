import type { Card, SeatId, Suit, TeamId } from '../engine/types';

// Context objects passed into archetype hooks. Each context exposes ONLY
// information the acting seat can legally see (their own hand, the state of
// the current trick, and any publicly-known data). The engine's buildCtxFor
// helper is responsible for stripping hidden information.

export interface BiddingCtx {
  seat: SeatId;
  team: TeamId;
  partner: SeatId;
  hand: readonly Card[];
  currentBid: number | null;
  currentBidder: SeatId | null;
  passes: readonly SeatId[];
  minLegalBid: number | null;
  // Full engine-computed bid set (ascending) honoring +1-vs-opp and
  // tier-jump-vs-partner. Archetypes MUST pick a value from this set or return
  // 'pass' — any other number is a bug that the loop's assertLegalAction will
  // throw on.
  legalBids: readonly number[];
}

export interface TrumpSetCtx {
  seat: SeatId;
  team: TeamId;
  hand: readonly Card[];
  winningBid: number;
  // Distinct suits present in the bidder's hand. Archetypes MUST pick from
  // this set; picking any other suit is a bug (the reducer rejects but the
  // loop asserts legality first and throws).
  legalSuits: readonly Suit[];
}

export interface TrickPlay {
  seat: SeatId;
  card: Card;
}

export interface PlayCtx {
  seat: SeatId;
  team: TeamId;
  hand: readonly Card[];
  // Engine-computed set of cards the seat may legally play right now.
  // Archetypes MUST choose from this set; picking outside it is a bug. The
  // loop's assertLegalAction throws before dispatching, so violations crash
  // loudly rather than stall silently. Respects follow-suit, concealed-trump
  // lead restriction, and post-ASK_FOR_TRUMP forced trump.
  legalCards: readonly Card[];
  currentTrick: {
    leader: SeatId;
    plays: readonly TrickPlay[];
    ledSuit: Suit | null;
  };
  tricksSoFar: readonly {
    leader: SeatId;
    winner: SeatId;
    plays: readonly TrickPlay[];
  }[];
  trumpRevealed: boolean;
  // Only populated when trump is revealed OR the seat is the bid winner.
  trumpSuit: Suit | null;
  bidWinner: SeatId;
  isBidWinner: boolean;
}

export interface AskCtx {
  seat: SeatId;
  team: TeamId;
  hand: readonly Card[];
  currentTrick: {
    leader: SeatId;
    plays: readonly TrickPlay[];
    ledSuit: Suit | null;
  };
  isBidWinner: boolean;
}

export interface Archetype {
  id: string;
  decideBid(ctx: BiddingCtx): number | 'pass';
  decideTrumpSuit(ctx: TrumpSetCtx): Suit;
  decidePlay(ctx: PlayCtx): Card;
  decideAskForTrump(ctx: AskCtx): boolean;
}
