import { cardPoints } from './deck';
import type { Card, GameState, Rank, SeatId, Suit, TrickCardPlay } from './types';
import { TEAM_OF } from './types';

// Traditional 28 rank order, applied to every suit (not just trump):
//   J (high) > 9 > A > 10 > K > Q > 8 > 7 (low).
// The point-earning cards — J (3), 9 (2), A/10 (1 each) — are promoted above
// the face cards; K/Q/8/7 carry no points and sit in their conventional order.
// This differs from bridge-style A-high ordering (which the earlier spec
// fallback used). Configurable per-variant later, but this is 28's default.
export const RANK_ORDER: Record<Rank, number> = {
  '7': 0,
  '8': 1,
  Q: 2,
  K: 3,
  '10': 4,
  A: 5,
  '9': 6,
  J: 7,
};

// Bidding tiers per spec: [14..19], [20..23], [24..28].
export function bidTier(bid: number): 0 | 1 | 2 {
  if (bid >= 24) return 2;
  if (bid >= 20) return 1;
  return 0;
}

export const MIN_BID = 14;
export const MAX_BID = 28;

// Returns the smallest bid `seat` could legally place given `state.bid`,
// or null if no legal bid exists (e.g. partner already in top tier with no room).
export function minLegalBid(state: GameState, seat: SeatId): number | null {
  const { currentBid, currentBidder } = state.bid;
  if (currentBid === null || currentBidder === null) {
    return MIN_BID;
  }
  let min = currentBid + 1;
  if (TEAM_OF[seat] === TEAM_OF[currentBidder]) {
    // Outbidding partner (same team): tier-jump rule.
    const partnerTier = bidTier(currentBid);
    if (partnerTier === 0) min = Math.max(min, 20);
    else if (partnerTier === 1) min = Math.max(min, 24);
    else return null; // partner is already in top tier — nowhere to jump.
  }
  return min > MAX_BID ? null : min;
}

export function isLegalBid(state: GameState, seat: SeatId, bid: number): boolean {
  const min = minLegalBid(state, seat);
  return min !== null && bid >= min && bid <= MAX_BID;
}

// ---- play-phase rules ----

// Trick-winner resolution. Walks plays in order, tagging each as trump-effective
// considering that an off-suit trump play pre-reveal triggers reveal for that play
// onward. Per spec: "before trump is revealed, trump cards play as their face
// suit" — so a trump-suit card played on the led suit while trump is still
// hidden is NOT trump; only off-suit trump plays flip reveal.
export interface TrickResult {
  winner: SeatId;
  revealedDuringTrick: boolean;
  pointsCaptured: number;
}

export function trickResult(
  plays: readonly TrickCardPlay[],
  ledSuit: Suit,
  trumpSuit: Suit | null,
  revealedAtStart: boolean,
): TrickResult {
  if (plays.length === 0) {
    throw new Error('trickResult: empty plays');
  }
  let eff = revealedAtStart;
  const tagged: { seat: SeatId; card: Card; isTrump: boolean }[] = [];
  for (const p of plays) {
    let isTrump = false;
    if (trumpSuit !== null && p.card.suit === trumpSuit) {
      if (eff) {
        isTrump = true;
      } else if (p.card.suit !== ledSuit) {
        // off-suit trump played while hidden → reveals and counts as trump.
        isTrump = true;
        eff = true;
      }
      // trump-suit card played as the led suit while hidden plays as face suit.
    }
    tagged.push({ seat: p.seat, card: p.card, isTrump });
  }
  const trumps = tagged.filter((t) => t.isTrump);
  const candidates = trumps.length > 0 ? trumps : tagged.filter((t) => t.card.suit === ledSuit);
  let best = candidates[0]!;
  for (let i = 1; i < candidates.length; i++) {
    const c = candidates[i]!;
    if (RANK_ORDER[c.card.rank] > RANK_ORDER[best.card.rank]) best = c;
  }
  let pointsCaptured = 0;
  for (const p of plays) pointsCaptured += cardPoints(p.card);
  return {
    winner: best.seat,
    revealedDuringTrick: eff && !revealedAtStart,
    pointsCaptured,
  };
}

// Does playing this card right now reveal trump (off-suit trump while hidden)?
export function playRevealsTrump(
  card: Card,
  ledSuit: Suit | null,
  trumpSuit: Suit | null,
  currentlyRevealed: boolean,
): boolean {
  if (currentlyRevealed) return false;
  if (trumpSuit === null) return false;
  if (card.suit !== trumpSuit) return false;
  if (ledSuit === null) return false; // leading doesn't reveal
  return card.suit !== ledSuit;
}

// The set of cards `seat` may legally play right now.
export function legalPlays(state: GameState, seat: SeatId): Card[] {
  if (state.phase !== 'playing') return [];
  if (state.turn !== seat) return [];
  const hand = state.hands[seat];

  // Post-ask-for-trump: asker must play a trump if they hold one.
  if (state.awaitingPlayAfterAsk === seat && state.trump.suit !== null) {
    const trumps = hand.filter((c) => c.suit === state.trump.suit);
    if (trumps.length > 0) return trumps;
    return [...hand];
  }

  const trick = state.currentTrick;
  const ledSuit = trick?.ledSuit ?? null;
  if (ledSuit === null) {
    // Concealed-trump lead restriction: the bid winner leading a trick while
    // trump is still unrevealed may NOT lead a trump-suit card if they hold
    // any non-trump card. If their hand is all trump, they're forced to lead
    // trump (the play itself will flip trump.revealed). Does not apply to
    // following, to discards when void, or once trump is revealed.
    if (
      seat === state.bid.winningBidder &&
      state.trump.suit !== null &&
      !state.trump.revealed
    ) {
      const nonTrump = hand.filter((c) => c.suit !== state.trump.suit);
      if (nonTrump.length > 0) return nonTrump;
    }
    return [...hand]; // leading.
  }

  const ofLed = hand.filter((c) => c.suit === ledSuit);
  if (ofLed.length > 0) return ofLed; // follow suit.
  return [...hand]; // void of led suit, any card is legal.
}

export function canAskForTrump(state: GameState, seat: SeatId): boolean {
  if (state.phase !== 'playing') return false;
  if (state.turn !== seat) return false;
  if (state.trump.revealed) return false;
  if (state.bid.winningBidder === seat) return false;
  if (state.awaitingPlayAfterAsk !== null) return false;
  const trick = state.currentTrick;
  if (trick === null || trick.ledSuit === null) return false;
  const hand = state.hands[seat];
  return !hand.some((c) => c.suit === trick.ledSuit);
}

