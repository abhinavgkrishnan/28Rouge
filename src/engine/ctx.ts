import type {
  AskCtx,
  BiddingCtx,
  PlayCtx,
  TrickPlay,
  TrumpSetCtx,
} from '../content/archetype';
import { legalPlays, minLegalBid } from './rules';
import { legalBidsFor, legalTrumpSuitsFor } from './selectors';
import type { GameState, SeatId } from './types';
import { TEAM_OF } from './types';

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

export function buildBiddingCtx(state: GameState, seat: SeatId): BiddingCtx {
  return {
    seat,
    team: TEAM_OF[seat],
    partner: partnerOf(seat),
    hand: state.hands[seat],
    currentBid: state.bid.currentBid,
    currentBidder: state.bid.currentBidder,
    passes: state.bid.passes,
    minLegalBid: minLegalBid(state, seat),
    legalBids: legalBidsFor(state, seat),
  };
}

export function buildTrumpSetCtx(state: GameState, seat: SeatId): TrumpSetCtx {
  if (state.bid.winningBid === null) {
    throw new Error('buildTrumpSetCtx called before a winning bid exists');
  }
  return {
    seat,
    team: TEAM_OF[seat],
    hand: state.hands[seat],
    winningBid: state.bid.winningBid,
    legalSuits: legalTrumpSuitsFor(state, seat),
  };
}

export function buildPlayCtx(state: GameState, seat: SeatId): PlayCtx {
  const trick = state.currentTrick;
  const currentTrick = {
    leader: trick ? trick.leader : seat,
    plays: (trick ? trick.plays : []) as readonly TrickPlay[],
    ledSuit: trick ? trick.ledSuit : null,
  };
  const bidWinner = state.bid.winningBidder;
  if (bidWinner === null) {
    throw new Error('buildPlayCtx called before a winning bid exists');
  }
  const isBidWinner = bidWinner === seat;
  // Trump suit is hidden from non-bid-winners until revealed.
  const trumpSuit =
    state.trump.revealed || isBidWinner ? state.trump.suit : null;
  return {
    seat,
    team: TEAM_OF[seat],
    hand: state.hands[seat],
    legalCards: legalPlays(state, seat),
    currentTrick,
    tricksSoFar: state.tricks.map((t) => ({
      leader: t.leader,
      winner: t.winner ?? t.leader, // unreachable: completed tricks always have a winner.
      plays: t.plays,
    })),
    trumpRevealed: state.trump.revealed,
    trumpSuit,
    bidWinner,
    isBidWinner,
  };
}

export function buildAskCtx(state: GameState, seat: SeatId): AskCtx {
  const trick = state.currentTrick;
  return {
    seat,
    team: TEAM_OF[seat],
    hand: state.hands[seat],
    currentTrick: {
      leader: trick ? trick.leader : seat,
      plays: (trick ? trick.plays : []) as readonly TrickPlay[],
      ledSuit: trick ? trick.ledSuit : null,
    },
    isBidWinner: state.bid.winningBidder === seat,
  };
}
