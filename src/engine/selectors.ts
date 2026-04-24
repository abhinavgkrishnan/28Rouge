import { canAskForTrump, legalPlays, MAX_BID, minLegalBid } from './rules';
import type { Action, GameState, SeatId, Suit } from './types';

// Canonical signature for an action, used to compare legality without deep-equal.
function actionKey(a: Action): string {
  switch (a.type) {
    case 'PLACE_BID':
      return `PLACE_BID:${a.seat}:${a.bid}`;
    case 'PASS_BID':
      return `PASS_BID:${a.seat}`;
    case 'SET_TRUMP':
      return `SET_TRUMP:${a.seat}:${a.suit}`;
    case 'PLAY_CARD':
      return `PLAY_CARD:${a.seat}:${a.cardId}`;
    case 'ASK_FOR_TRUMP':
      return `ASK_FOR_TRUMP:${a.seat}`;
    case 'DEAL':
      return `DEAL:${a.seed}`;
    case 'RESOLVE_TRICK':
    case 'END_ROUND':
      return a.type;
  }
}

// Asserts that `action` is currently legal for its declared seat. Throws on
// violation — used by the app loop to make archetype bugs crash loudly rather
// than stall silently. UI handlers should NOT use this; user clicks can race
// with state changes and should degrade gracefully via console.warn.
export function assertLegalAction(state: GameState, action: Action): void {
  // Engine-internal / seedable actions are always valid to dispatch.
  if (action.type === 'DEAL' || action.type === 'RESOLVE_TRICK' || action.type === 'END_ROUND') {
    return;
  }
  const seat = action.seat;
  const legal = legalActions(state, seat);
  const key = actionKey(action);
  if (!legal.some((a) => actionKey(a) === key)) {
    const phase = state.phase;
    throw new Error(
      `[engine] illegal ${action.type} for ${seat} during ${phase}: ${key}. ` +
        `Legal: ${legal.map(actionKey).join(', ') || '<none>'}`,
    );
  }
}

export function legalBidsFor(state: GameState, seat: SeatId): number[] {
  if (state.phase !== 'bidding') return [];
  if (state.turn !== seat) return [];
  if (state.bid.passes.includes(seat)) return [];
  const min = minLegalBid(state, seat);
  if (min === null) return [];
  const out: number[] = [];
  for (let b = min; b <= MAX_BID; b++) out.push(b);
  return out;
}

export function legalTrumpSuitsFor(state: GameState, seat: SeatId): Suit[] {
  if (state.phase !== 'awaitingTrumpSet') return [];
  if (state.bid.winningBidder !== seat) return [];
  const seen = new Set<Suit>();
  for (const c of state.hands[seat]) seen.add(c.suit);
  return [...seen];
}

export function legalActions(state: GameState, seat: SeatId): Action[] {
  const out: Action[] = [];
  if (state.phase === 'bidding' && state.turn === seat) {
    for (const bid of legalBidsFor(state, seat)) {
      out.push({ type: 'PLACE_BID', seat, bid });
    }
    if (!state.bid.passes.includes(seat)) {
      out.push({ type: 'PASS_BID', seat });
    }
    return out;
  }
  if (state.phase === 'awaitingTrumpSet' && state.turn === seat) {
    for (const suit of legalTrumpSuitsFor(state, seat)) {
      out.push({ type: 'SET_TRUMP', seat, suit });
    }
    return out;
  }
  if (state.phase === 'playing' && state.turn === seat) {
    for (const card of legalPlays(state, seat)) {
      out.push({ type: 'PLAY_CARD', seat, cardId: card.id });
    }
    if (canAskForTrump(state, seat)) {
      out.push({ type: 'ASK_FOR_TRUMP', seat });
    }
    return out;
  }
  return out;
}
