export type Suit = 'spades' | 'hearts' | 'diamonds' | 'clubs';
export type Rank = 'A' | 'K' | 'Q' | 'J' | '10' | '9' | '8' | '7';

export interface Card {
  id: string;
  suit: Suit;
  rank: Rank;
}

export type SeatId = 'player' | 'partner' | 'oppL' | 'oppR';
export type TeamId = 'us' | 'them';

export const TEAM_OF: Record<SeatId, TeamId> = {
  player: 'us',
  partner: 'us',
  oppL: 'them',
  oppR: 'them',
};

// Tier rule for outbidding partner (same team): bid must land in a strictly
// higher tier than partner's bid. Tiers: [14..19], [20..23], [24..28].
// Against opponents, +1 suffices.
export type Phase =
  | 'dealing'
  | 'bidding'
  | 'awaitingTrumpSet'
  | 'playing'
  | 'roundEnd';

export interface TrickCardPlay {
  seat: SeatId;
  card: Card;
}

export interface Trick {
  leader: SeatId;
  plays: TrickCardPlay[];
  ledSuit: Suit | null;
  winner: SeatId | null;
  pointsCaptured: number;
  // Snapshot of trump.revealed at the moment this trick started. Needed because
  // an off-suit trump play or ASK_FOR_TRUMP during the trick can flip
  // trump.revealed mid-trick, and winner determination needs the pre-play view.
  revealedAtStart: boolean;
}

export interface BidState {
  currentBid: number | null;
  currentBidder: SeatId | null;
  passes: SeatId[];
  winningBid: number | null;
  winningBidder: SeatId | null;
}

export interface GameState {
  seed: string;
  phase: Phase;
  hands: Record<SeatId, Card[]>;
  initialHands: Record<SeatId, Card[]>;
  trump: {
    suit: Suit | null;
    setBy: SeatId | null;
    revealed: boolean;
  };
  bid: BidState;
  tricks: Trick[];
  currentTrick: Trick | null;
  turn: SeatId | null;
  scores: Record<TeamId, number>;
  roundResult: {
    bidderTeam: TeamId;
    bid: number;
    pointsCaptured: number;
    hit: boolean;
  } | null;
  // Transient bookkeeping for ASK_FOR_TRUMP: when set, the named seat must
  // play a trump next (if they hold one). Cleared after that seat plays.
  awaitingPlayAfterAsk: SeatId | null;
  // milestone 1 ends here. do not add more fields.
}

export type Action =
  | { type: 'DEAL'; seed: string }
  | { type: 'PLACE_BID'; seat: SeatId; bid: number }
  | { type: 'PASS_BID'; seat: SeatId }
  | { type: 'SET_TRUMP'; seat: SeatId; suit: Suit }
  | { type: 'PLAY_CARD'; seat: SeatId; cardId: string }
  | { type: 'ASK_FOR_TRUMP'; seat: SeatId }
  | { type: 'RESOLVE_TRICK' }
  | { type: 'END_ROUND' };

export interface Engine {
  initial(seed: string): GameState;
  reduce(state: GameState, action: Action): GameState;
  legalActions(state: GameState, seat: SeatId): Action[];
}
