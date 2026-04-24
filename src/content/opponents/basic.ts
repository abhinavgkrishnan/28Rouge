import type { Archetype } from '../archetype';
import { longestSuit, pickLowest, pointCount } from '../util';

export const BASIC: Archetype = {
  id: 'basic',

  // Bids if holds ≥3 point cards. Base value = 14 + (n−3), capped at 22; will
  // raise into tier 1 (20-23) when legality demands it. Effective ceiling 23,
  // enforced by filtering legalBids. Picks the smallest legal bid ≥ desired,
  // else the largest legal bid within the ceiling.
  decideBid(ctx) {
    const points = pointCount(ctx.hand);
    if (points < 3) return 'pass';
    const desired = Math.min(22, 14 + (points - 3));
    const candidates = ctx.legalBids.filter((b) => b <= 23);
    if (candidates.length === 0) return 'pass';
    return candidates.find((b) => b >= desired) ?? candidates[candidates.length - 1]!;
  },

  decideTrumpSuit(ctx) {
    const preferred = longestSuit(ctx.hand);
    return ctx.legalSuits.includes(preferred) ? preferred : ctx.legalSuits[0]!;
  },

  // Lead from a jack-suit if possible, follow led suit with lowest, otherwise
  // discard lowest non-trump. All candidate selections pull from ctx.legalCards
  // so the reducer always accepts the play (respects follow-suit + concealed-
  // trump lead + post-ASK forced-trump).
  decidePlay(ctx) {
    const legal = ctx.legalCards;
    const { ledSuit, plays } = ctx.currentTrick;
    const isLeading = plays.length === 0;
    const trump = ctx.trumpSuit;

    if (isLeading) {
      const jack = legal.find((c) => c.rank === 'J');
      if (jack) {
        const sameSuit = legal.filter((c) => c.suit === jack.suit);
        if (sameSuit.length > 0) return pickLowest(sameSuit);
      }
      const offTrump = trump !== null ? legal.filter((c) => c.suit !== trump) : legal;
      return pickLowest(offTrump.length > 0 ? offTrump : legal);
    }

    if (ledSuit !== null) {
      const following = legal.filter((c) => c.suit === ledSuit);
      if (following.length > 0) return pickLowest(following);
    }
    const offTrump = trump !== null ? legal.filter((c) => c.suit !== trump) : legal;
    return pickLowest(offTrump.length > 0 ? offTrump : legal);
  },

  // Engine only calls this when asking is legal (void + unrevealed + not bid winner).
  // Basic always asks when void — spec: "returns true when void."
  decideAskForTrump() {
    return true;
  },
};
