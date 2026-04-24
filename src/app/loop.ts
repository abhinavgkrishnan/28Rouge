import { BASIC } from '../content/opponents/basic';
import { STEADY } from '../content/partners/steady';
import {
  assertLegalAction,
  buildAskCtx,
  buildBiddingCtx,
  buildPlayCtx,
  buildTrumpSetCtx,
  canAskForTrump,
} from '../engine';
import type { Action, GameState, SeatId } from '../engine/types';
import { gameStore } from './store';

const HUMAN: SeatId = 'player';

const AI_BID_DELAY = 500;
const AI_TRUMP_DELAY = 500;
const AI_PLAY_DELAY = 500;
const TRICK_RESOLVE_DELAY = 700;
const ROUND_END_DELAY = 400;

function archeFor(seat: SeatId) {
  return seat === 'oppL' || seat === 'oppR' ? BASIC : STEADY;
}

// All archetype-sourced dispatches go through this, so a bug in an archetype
// (returning an illegal card/bid/suit) crashes loudly the moment it happens —
// it no longer stalls the loop by bouncing off the reducer's silent-reject.
function dispatchAI(state: GameState, action: Action): void {
  assertLegalAction(state, action);
  gameStore.getState().dispatch(action);
}

// Each tick reads the live state and may schedule one timer to dispatch the
// next action. Subscribers re-invoke the tick after each dispatch, so the loop
// is reactive — there is no internal interval.
function tick(): void {
  const s = gameStore.getState().state;

  if (s.phase === 'dealing') {
    gameStore.getState().dispatch({ type: 'DEAL', seed: s.seed });
    return;
  }

  if (s.phase === 'bidding') {
    if (s.turn === null || s.turn === HUMAN) return;
    const seat = s.turn;
    setTimeout(() => {
      const live = gameStore.getState().state;
      if (live.phase !== 'bidding' || live.turn !== seat) return;
      const decision = archeFor(seat).decideBid(buildBiddingCtx(live, seat));
      dispatchAI(
        live,
        decision === 'pass'
          ? { type: 'PASS_BID', seat }
          : { type: 'PLACE_BID', seat, bid: decision },
      );
    }, AI_BID_DELAY);
    return;
  }

  if (s.phase === 'awaitingTrumpSet') {
    const winner = s.bid.winningBidder;
    if (winner === null || winner === HUMAN) return;
    setTimeout(() => {
      const live = gameStore.getState().state;
      if (live.phase !== 'awaitingTrumpSet' || live.bid.winningBidder !== winner) return;
      const suit = archeFor(winner).decideTrumpSuit(buildTrumpSetCtx(live, winner));
      dispatchAI(live, { type: 'SET_TRUMP', seat: winner, suit });
    }, AI_TRUMP_DELAY);
    return;
  }

  if (s.phase === 'playing') {
    if (s.currentTrick !== null && s.currentTrick.plays.length === 4) {
      setTimeout(() => {
        const live = gameStore.getState().state;
        if (live.currentTrick === null || live.currentTrick.plays.length !== 4) return;
        gameStore.getState().dispatch({ type: 'RESOLVE_TRICK' });
        const after = gameStore.getState().state;
        if (after.tricks.length === 8) {
          setTimeout(() => {
            const live2 = gameStore.getState().state;
            if (live2.phase !== 'playing' || live2.tricks.length !== 8) return;
            gameStore.getState().dispatch({ type: 'END_ROUND' });
          }, ROUND_END_DELAY);
        }
      }, TRICK_RESOLVE_DELAY);
      return;
    }

    if (s.turn === null || s.turn === HUMAN) return;
    const seat = s.turn;
    setTimeout(() => {
      const live = gameStore.getState().state;
      if (live.phase !== 'playing' || live.turn !== seat) return;
      // Try ask-for-trump first when legal — basic opponent uses it; steady doesn't.
      if (canAskForTrump(live, seat)) {
        const wantsAsk = archeFor(seat).decideAskForTrump(buildAskCtx(live, seat));
        if (wantsAsk) {
          dispatchAI(live, { type: 'ASK_FOR_TRUMP', seat });
          return;
        }
      }
      const card = archeFor(seat).decidePlay(buildPlayCtx(live, seat));
      dispatchAI(live, { type: 'PLAY_CARD', seat, cardId: card.id });
    }, AI_PLAY_DELAY);
    return;
  }

  // 'roundEnd' is human-driven — waits for NEW HAND.
}

export function startLoop(): () => void {
  const unsubscribe = gameStore.subscribe(() => tick());
  tick();
  return unsubscribe;
}

// Helper for screens to determine when the human should be acting.
export function isHumanTurn(s: GameState): boolean {
  if (s.phase === 'bidding') return s.turn === HUMAN;
  if (s.phase === 'awaitingTrumpSet') return s.bid.winningBidder === HUMAN;
  if (s.phase === 'playing') {
    if (s.currentTrick !== null && s.currentTrick.plays.length === 4) return false;
    return s.turn === HUMAN;
  }
  return false;
}
