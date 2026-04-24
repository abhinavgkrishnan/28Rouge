import type { Archetype } from '../archetype';
import { longestSuit, pickLowest, pointCount } from '../util';

export const STEADY: Archetype = {
  id: 'steady',

  // Bids only if holds ≥2 point cards. Value = 14 + (n−2), capped at 19.
  // Steady never tier-jumps — filters legalBids to the tier-0 range (≤19) and
  // picks the smallest bid at least as large as `desired`, else the largest
  // tier-0 option. Returning 'pass' when no tier-0 legal bid exists.
  decideBid(ctx) {
    const points = pointCount(ctx.hand);
    if (points < 2) return 'pass';
    const desired = Math.min(19, 14 + (points - 2));
    const candidates = ctx.legalBids.filter((b) => b <= 19);
    if (candidates.length === 0) return 'pass';
    return candidates.find((b) => b >= desired) ?? candidates[candidates.length - 1]!;
  },

  decideTrumpSuit(ctx) {
    const preferred = longestSuit(ctx.hand);
    return ctx.legalSuits.includes(preferred) ? preferred : ctx.legalSuits[0]!;
  },

  // Follow-suit: play lowest-point card of led suit. When void, discard the
  // lowest-point off-trump card — steady never trumps voluntarily. Trumps are
  // played only if hand is entirely trump (forced). All candidate selections
  // are filtered through ctx.legalCards so the engine never rejects the play.
  decidePlay(ctx) {
    const legal = ctx.legalCards;
    const { ledSuit } = ctx.currentTrick;
    if (ledSuit !== null) {
      const following = legal.filter((c) => c.suit === ledSuit);
      if (following.length > 0) return pickLowest(following);
    }
    const trump = ctx.trumpSuit;
    const offTrump = trump !== null ? legal.filter((c) => c.suit !== trump) : legal;
    return pickLowest(offTrump.length > 0 ? offTrump : legal);
  },

  decideAskForTrump() {
    return false;
  },
};
