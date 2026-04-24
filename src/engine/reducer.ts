import { STANDARD_28_DECK } from '../content/decks/standard28';
import { createRng, shuffle } from './deck';
import {
  canAskForTrump,
  isLegalBid,
  legalPlays,
  playRevealsTrump,
  trickResult,
} from './rules';
import type {
  Action,
  Card,
  GameState,
  SeatId,
  Suit,
  Trick,
} from './types';
import { TEAM_OF } from './types';

export const SEAT_ORDER: readonly SeatId[] = ['player', 'partner', 'oppL', 'oppR'];

function partnerOf(seat: SeatId): SeatId {
  switch (seat) {
    case 'player':
      return 'partner';
    case 'partner':
      return 'player';
    case 'oppL':
      return 'oppR';
    case 'oppR':
      return 'oppL';
  }
}

export function initial(seed: string): GameState {
  return {
    seed,
    phase: 'dealing',
    hands: { player: [], partner: [], oppL: [], oppR: [] },
    initialHands: { player: [], partner: [], oppL: [], oppR: [] },
    trump: { suit: null, setBy: null, revealed: false },
    bid: {
      currentBid: null,
      currentBidder: null,
      passes: [],
      winningBid: null,
      winningBidder: null,
    },
    tricks: [],
    currentTrick: null,
    turn: null,
    scores: { us: 0, them: 0 },
    roundResult: null,
    awaitingPlayAfterAsk: null,
  };
}

export function reduce(state: GameState, action: Action): GameState {
  switch (action.type) {
    case 'DEAL':
      return deal(state, action.seed);
    case 'PLACE_BID':
      return placeBid(state, action.seat, action.bid);
    case 'PASS_BID':
      return passBid(state, action.seat);
    case 'SET_TRUMP':
      return setTrump(state, action.seat, action.suit);
    case 'PLAY_CARD':
      return playCard(state, action.seat, action.cardId);
    case 'ASK_FOR_TRUMP':
      return askForTrump(state, action.seat);
    case 'RESOLVE_TRICK':
      return resolveTrick(state);
    case 'END_ROUND':
      return endRound(state);
  }
}

// ---- dealing + bidding ----

function deal(_state: GameState, seed: string): GameState {
  const shuffled = shuffle(STANDARD_28_DECK, createRng(seed));
  const hands: Record<SeatId, Card[]> = {
    player: shuffled.slice(0, 4),
    partner: shuffled.slice(4, 8),
    oppL: shuffled.slice(8, 12),
    oppR: shuffled.slice(12, 16),
  };
  return {
    ...initial(seed),
    phase: 'bidding',
    hands,
    initialHands: {
      player: [...hands.player],
      partner: [...hands.partner],
      oppL: [...hands.oppL],
      oppR: [...hands.oppR],
    },
    turn: 'player',
  };
}

function placeBid(state: GameState, seat: SeatId, bid: number): GameState {
  if (state.phase !== 'bidding') return state;
  if (state.turn !== seat) return state;
  if (state.bid.passes.includes(seat)) return state;
  if (!isLegalBid(state, seat, bid)) return state;
  return advanceBidding({
    ...state,
    bid: { ...state.bid, currentBid: bid, currentBidder: seat },
  });
}

function passBid(state: GameState, seat: SeatId): GameState {
  if (state.phase !== 'bidding') return state;
  if (state.turn !== seat) return state;
  if (state.bid.passes.includes(seat)) return state;
  return advanceBidding({
    ...state,
    bid: { ...state.bid, passes: [...state.bid.passes, seat] },
  });
}

function nextBidderSeat(state: GameState): SeatId | null {
  const from = state.turn === null ? -1 : SEAT_ORDER.indexOf(state.turn);
  for (let k = 1; k <= 4; k++) {
    const candidate = SEAT_ORDER[(from + k) % 4]!;
    if (!state.bid.passes.includes(candidate)) return candidate;
  }
  return null;
}

function advanceBidding(state: GameState): GameState {
  const { passes, currentBidder, currentBid } = state.bid;
  if (passes.length >= 3 && currentBidder !== null && currentBid !== null) {
    return finalizeBid(state, currentBidder, currentBid);
  }
  const next = nextBidderSeat(state);
  // All seats passed with no bid — m1 placeholder: force player to 14.
  if (next === null) {
    return finalizeBid(state, 'player', 14);
  }
  return { ...state, turn: next };
}

// Finalizing the bid triggers the second batch deal so the bid winner can
// pick a trump card from their full 8-card hand. Re-derived from state.seed so
// no undealt-deck field is needed.
function finalizeBid(state: GameState, winner: SeatId, bid: number): GameState {
  const shuffled = shuffle(STANDARD_28_DECK, createRng(state.seed));
  const second: Record<SeatId, Card[]> = {
    player: shuffled.slice(16, 20),
    partner: shuffled.slice(20, 24),
    oppL: shuffled.slice(24, 28),
    oppR: shuffled.slice(28, 32),
  };
  const hands: Record<SeatId, Card[]> = {
    player: [...state.hands.player, ...second.player],
    partner: [...state.hands.partner, ...second.partner],
    oppL: [...state.hands.oppL, ...second.oppL],
    oppR: [...state.hands.oppR, ...second.oppR],
  };
  return {
    ...state,
    phase: 'awaitingTrumpSet',
    turn: winner,
    hands,
    initialHands: {
      player: [...hands.player],
      partner: [...hands.partner],
      oppL: [...hands.oppL],
      oppR: [...hands.oppR],
    },
    bid: { ...state.bid, winningBidder: winner, winningBid: bid },
  };
}

// ---- trump set ----

// Count trump-suit cards held by a given team.
export function teamTrumpCount(
  hands: Record<SeatId, Card[]>,
  team: 'us' | 'them',
  trumpSuit: Suit,
): number {
  let n = 0;
  for (const seat of SEAT_ORDER) {
    if (TEAM_OF[seat] !== team) continue;
    for (const c of hands[seat]) if (c.suit === trumpSuit) n += 1;
  }
  return n;
}

function setTrump(state: GameState, seat: SeatId, suit: Suit): GameState {
  if (state.phase !== 'awaitingTrumpSet') return state;
  if (state.bid.winningBidder !== seat) return state;
  if (!state.hands[seat].some((c) => c.suit === suit)) return state;

  // Invalid-hand rule: if bid winner's team has zero trump cards, redeal.
  // Under m1's "bidder picks a card from their hand" mechanic this condition
  // can't naturally fire (the picked card itself counts), but the check lives
  // here for rule completeness and future variants.
  const team = TEAM_OF[seat];
  if (teamTrumpCount(state.hands, team, suit) === 0) {
    const redealSeed = `${state.seed}:redeal`;
    // eslint-disable-next-line no-console
    console.info(`[engine] invalid hand: team ${team} void of ${suit}, redealing as ${redealSeed}`);
    return reduce(initial(redealSeed), { type: 'DEAL', seed: redealSeed });
  }

  return {
    ...state,
    phase: 'playing',
    turn: seat,
    trump: { suit, setBy: seat, revealed: false },
  };
}

// ---- playing ----

function askForTrump(state: GameState, seat: SeatId): GameState {
  if (!canAskForTrump(state, seat)) return state;
  return {
    ...state,
    trump: { ...state.trump, revealed: true },
    awaitingPlayAfterAsk: seat,
  };
}

function playCard(state: GameState, seat: SeatId, cardId: string): GameState {
  if (state.phase !== 'playing') return state;
  if (state.turn !== seat) return state;
  // Reject additional plays while the previous trick sits at 4 plays awaiting RESOLVE_TRICK.
  if (state.currentTrick !== null && state.currentTrick.plays.length >= 4) return state;
  const hand = state.hands[seat];
  const card = hand.find((c) => c.id === cardId);
  if (card === undefined) return state;

  const legals = legalPlays(state, seat);
  if (!legals.some((c) => c.id === cardId)) return state;

  // Start a new trick on the first play; snapshot trump-revealed state.
  let trick: Trick =
    state.currentTrick ?? {
      leader: seat,
      plays: [],
      ledSuit: null,
      winner: null,
      pointsCaptured: 0,
      revealedAtStart: state.trump.revealed,
    };

  let reveals = playRevealsTrump(
    card,
    trick.ledSuit,
    state.trump.suit,
    state.trump.revealed,
  );
  // Forced all-trump lead by the bid winner also reveals trump. The concealed-
  // trump lead restriction only permits trump leads when the bidder holds no
  // non-trump card, so any trump lead in that state is by construction forced.
  if (
    !reveals &&
    trick.ledSuit === null &&
    seat === state.bid.winningBidder &&
    state.trump.suit !== null &&
    !state.trump.revealed &&
    card.suit === state.trump.suit
  ) {
    reveals = true;
  }

  const newPlays = [...trick.plays, { seat, card }];
  trick = {
    ...trick,
    plays: newPlays,
    ledSuit: trick.ledSuit ?? card.suit,
  };

  const newHands: Record<SeatId, Card[]> = {
    ...state.hands,
    [seat]: hand.filter((c) => c.id !== cardId),
  };

  const awaitingAfter = state.awaitingPlayAfterAsk === seat ? null : state.awaitingPlayAfterAsk;

  let next: GameState = {
    ...state,
    hands: newHands,
    currentTrick: trick,
    trump: reveals ? { ...state.trump, revealed: true } : state.trump,
    awaitingPlayAfterAsk: awaitingAfter,
  };

  if (newPlays.length === 4) {
    // Leave the full trick visible so the app loop can animate a beat
    // before dispatching RESOLVE_TRICK. Turn stays on the last seat to play
    // until RESOLVE_TRICK advances it to the winner.
    return next;
  }

  const fromIdx = SEAT_ORDER.indexOf(seat);
  return { ...next, turn: SEAT_ORDER[(fromIdx + 1) % 4]! };
}

function resolveTrick(state: GameState): GameState {
  const trick = state.currentTrick;
  if (trick === null) return state;
  if (trick.plays.length !== 4) return state;
  if (trick.ledSuit === null) return state;

  const result = trickResult(
    trick.plays,
    trick.ledSuit,
    state.trump.suit,
    trick.revealedAtStart,
  );

  const completed: Trick = {
    ...trick,
    winner: result.winner,
    pointsCaptured: result.pointsCaptured,
  };

  const team = TEAM_OF[result.winner];
  return {
    ...state,
    tricks: [...state.tricks, completed],
    currentTrick: null,
    turn: result.winner,
    scores: { ...state.scores, [team]: state.scores[team] + result.pointsCaptured },
  };
}

function endRound(state: GameState): GameState {
  if (state.bid.winningBidder === null || state.bid.winningBid === null) {
    return state;
  }
  const bidderTeam = TEAM_OF[state.bid.winningBidder];
  const pointsCaptured = state.scores[bidderTeam];
  return {
    ...state,
    phase: 'roundEnd',
    turn: null,
    currentTrick: null,
    roundResult: {
      bidderTeam,
      bid: state.bid.winningBid,
      pointsCaptured,
      hit: pointsCaptured >= state.bid.winningBid,
    },
  };
}

export { partnerOf };
