import { describe, expect, it } from 'vitest';
import {
  assertLegalAction,
  bidTier,
  canAskForTrump,
  initial,
  legalActions,
  legalBidsFor,
  legalPlays,
  reduce,
  teamTrumpCount,
  trickResult,
} from '../engine';
import type { Card, GameState, Rank, SeatId, Suit } from '../engine/types';

const c = (suit: Suit, rank: Rank): Card => ({
  id: `${suit[0]}-${rank}`,
  suit,
  rank,
});

const play = (seat: SeatId, card: Card) => ({ seat, card });

function dealt(seed = 'seed-1') {
  return reduce(initial(seed), { type: 'DEAL', seed });
}

describe('bidTier', () => {
  it('assigns tiers per spec', () => {
    expect(bidTier(14)).toBe(0);
    expect(bidTier(19)).toBe(0);
    expect(bidTier(20)).toBe(1);
    expect(bidTier(23)).toBe(1);
    expect(bidTier(24)).toBe(2);
    expect(bidTier(28)).toBe(2);
  });
});

describe('DEAL', () => {
  it('moves to bidding, 4 cards per seat, player to act', () => {
    const s = dealt();
    expect(s.phase).toBe('bidding');
    expect(s.turn).toBe('player');
    for (const seat of ['player', 'partner', 'oppL', 'oppR'] as const) {
      expect(s.hands[seat]).toHaveLength(4);
    }
  });

  it('snapshots initialHands matching current hands', () => {
    const s = dealt();
    for (const seat of ['player', 'partner', 'oppL', 'oppR'] as const) {
      expect(s.initialHands[seat].map((c) => c.id)).toEqual(s.hands[seat].map((c) => c.id));
    }
  });

  it('is reproducible from the same seed', () => {
    const a = dealt('seedX');
    const b = dealt('seedX');
    for (const seat of ['player', 'partner', 'oppL', 'oppR'] as const) {
      expect(a.hands[seat].map((c) => c.id)).toEqual(b.hands[seat].map((c) => c.id));
    }
  });
});

describe('bidding: legality', () => {
  it('minimum bid is 14, maximum is 28', () => {
    const s = dealt();
    expect(reduce(s, { type: 'PLACE_BID', seat: 'player', bid: 13 }).bid.currentBid).toBeNull();
    expect(reduce(s, { type: 'PLACE_BID', seat: 'player', bid: 29 }).bid.currentBid).toBeNull();
    expect(reduce(s, { type: 'PLACE_BID', seat: 'player', bid: 14 }).bid.currentBid).toBe(14);
    expect(reduce(s, { type: 'PLACE_BID', seat: 'player', bid: 28 }).bid.currentBid).toBe(28);
  });

  it('ignores actions from seats whose turn it is not', () => {
    const s = dealt();
    const r = reduce(s, { type: 'PLACE_BID', seat: 'partner', bid: 14 });
    expect(r.bid.currentBid).toBeNull();
    expect(r.turn).toBe('player');
  });

  it('outbidding an opponent requires +1', () => {
    let s = dealt();
    s = reduce(s, { type: 'PLACE_BID', seat: 'player', bid: 14 });
    s = reduce(s, { type: 'PASS_BID', seat: 'partner' });
    // oppL (team them) trying to match player (team us) at 14 is illegal.
    expect(reduce(s, { type: 'PLACE_BID', seat: 'oppL', bid: 14 }).bid.currentBidder).toBe('player');
    // +1 suffices.
    const r = reduce(s, { type: 'PLACE_BID', seat: 'oppL', bid: 15 });
    expect(r.bid.currentBid).toBe(15);
    expect(r.bid.currentBidder).toBe('oppL');
  });

  it('outbidding partner requires a tier jump: 14 → at least 20', () => {
    let s = dealt();
    s = reduce(s, { type: 'PLACE_BID', seat: 'player', bid: 15 });
    // partner (same team) bidding 16 is same-tier → rejected.
    expect(reduce(s, { type: 'PLACE_BID', seat: 'partner', bid: 16 }).bid.currentBid).toBe(15);
    expect(reduce(s, { type: 'PLACE_BID', seat: 'partner', bid: 19 }).bid.currentBid).toBe(15);
    // 20 jumps the tier — legal.
    expect(reduce(s, { type: 'PLACE_BID', seat: 'partner', bid: 20 }).bid.currentBidder).toBe('partner');
  });

  it('partner tier 1 → 2: requires at least 24', () => {
    let s = dealt();
    s = reduce(s, { type: 'PLACE_BID', seat: 'player', bid: 20 });
    expect(reduce(s, { type: 'PLACE_BID', seat: 'partner', bid: 23 }).bid.currentBid).toBe(20);
    expect(reduce(s, { type: 'PLACE_BID', seat: 'partner', bid: 24 }).bid.currentBidder).toBe('partner');
  });

  it('partner cannot outbid once they are in tier 2', () => {
    let s = dealt();
    s = reduce(s, { type: 'PLACE_BID', seat: 'player', bid: 24 });
    // partner trying 25, 28 — all same tier, no higher tier exists → reject.
    expect(reduce(s, { type: 'PLACE_BID', seat: 'partner', bid: 25 }).bid.currentBidder).toBe('player');
    expect(reduce(s, { type: 'PLACE_BID', seat: 'partner', bid: 28 }).bid.currentBidder).toBe('player');
  });

  it('legalBidsFor produces the bid range for the acting seat', () => {
    const s = dealt();
    const opts = legalBidsFor(s, 'player');
    expect(opts[0]).toBe(14);
    expect(opts.at(-1)).toBe(28);
    expect(opts).toHaveLength(15);
    // non-acting seats get no options.
    expect(legalBidsFor(s, 'partner')).toEqual([]);
  });

  it('legalActions includes PASS plus all legal bids for the acting seat', () => {
    const s = dealt();
    const acts = legalActions(s, 'player');
    expect(acts.some((a) => a.type === 'PASS_BID')).toBe(true);
    expect(acts.filter((a) => a.type === 'PLACE_BID')).toHaveLength(15);
  });
});

describe('bidding: pass resolution', () => {
  it('3 passes ends bidding, last bidder wins', () => {
    let s = dealt();
    s = reduce(s, { type: 'PLACE_BID', seat: 'player', bid: 14 });
    s = reduce(s, { type: 'PASS_BID', seat: 'partner' });
    s = reduce(s, { type: 'PASS_BID', seat: 'oppL' });
    s = reduce(s, { type: 'PASS_BID', seat: 'oppR' });
    expect(s.phase).toBe('awaitingTrumpSet');
    expect(s.bid.winningBidder).toBe('player');
    expect(s.bid.winningBid).toBe(14);
    expect(s.turn).toBe('player');
  });

  it('turn advances past passed seats', () => {
    let s = dealt();
    s = reduce(s, { type: 'PASS_BID', seat: 'player' });
    expect(s.turn).toBe('partner');
    s = reduce(s, { type: 'PLACE_BID', seat: 'partner', bid: 14 });
    expect(s.turn).toBe('oppL'); // skips player (passed).
    s = reduce(s, { type: 'PASS_BID', seat: 'oppL' });
    expect(s.turn).toBe('oppR');
    s = reduce(s, { type: 'PASS_BID', seat: 'oppR' });
    expect(s.phase).toBe('awaitingTrumpSet');
    expect(s.bid.winningBidder).toBe('partner');
  });

  it('if all seats pass with no bid, m1 placeholder forces player to 14', () => {
    let s = dealt();
    s = reduce(s, { type: 'PASS_BID', seat: 'player' });
    s = reduce(s, { type: 'PASS_BID', seat: 'partner' });
    s = reduce(s, { type: 'PASS_BID', seat: 'oppL' });
    s = reduce(s, { type: 'PASS_BID', seat: 'oppR' });
    expect(s.phase).toBe('awaitingTrumpSet');
    expect(s.bid.winningBidder).toBe('player');
    expect(s.bid.winningBid).toBe(14);
  });

  it('passing seats cannot act again', () => {
    let s = dealt();
    s = reduce(s, { type: 'PASS_BID', seat: 'player' });
    // player tries to bid after passing — ignored even if it were their turn.
    const r = reduce(s, { type: 'PLACE_BID', seat: 'player', bid: 14 });
    expect(r.bid.currentBid).toBeNull();
  });
});

// ---- trick resolution ----

describe('trickResult', () => {
  it('highest led-suit card wins when no trump is played (28 order: 9 beats A)', () => {
    const r = trickResult(
      [
        play('player', c('clubs', '9')),
        play('partner', c('clubs', 'K')),
        play('oppL', c('clubs', 'A')),
        play('oppR', c('clubs', '7')),
      ],
      'clubs',
      'hearts',
      false,
    );
    // In 28: J > 9 > A > 10 > K > Q > 8 > 7. Only 9 is the highest among
    // the four played here — player wins, not oppL.
    expect(r.winner).toBe('player');
    expect(r.revealedDuringTrick).toBe(false);
    // Sum of all points captured in the trick: 9=2, K=0, A=1, 7=0 → 3.
    expect(r.pointsCaptured).toBe(3);
  });

  it('off-suit trump while hidden wins the trick and reveals trump', () => {
    const r = trickResult(
      [
        play('player', c('clubs', 'A')),
        play('partner', c('clubs', '7')),
        play('oppL', c('hearts', '7')),
        play('oppR', c('clubs', 'K')),
      ],
      'clubs',
      'hearts',
      false,
    );
    expect(r.winner).toBe('oppL');
    expect(r.revealedDuringTrick).toBe(true);
  });

  it('highest trump beats lower trump', () => {
    const r = trickResult(
      [
        play('player', c('clubs', 'A')),
        play('partner', c('hearts', '9')), // off-suit trump reveals + trumps
        play('oppL', c('hearts', 'J')), // higher trump (J > 9 in standard A-high order)
        play('oppR', c('clubs', 'K')),
      ],
      'clubs',
      'hearts',
      false,
    );
    expect(r.winner).toBe('oppL');
    expect(r.revealedDuringTrick).toBe(true);
  });

  it('within trump, 28 order applies: J > 9 > A > 10 > K > Q > 8 > 7', () => {
    const r = trickResult(
      [
        play('player', c('clubs', '7')),
        play('partner', c('hearts', '9')), // trump; 9 is the 2nd-highest
        play('oppL', c('hearts', 'A')), // trump; A is below 9 in 28 order
        play('oppR', c('hearts', '8')),
      ],
      'clubs',
      'hearts',
      true,
    );
    // partner's 9♥ beats oppL's A♥ because 9 > A in 28 rank ordering.
    expect(r.winner).toBe('partner');
  });

  it('J is the highest of any suit (including trump)', () => {
    const r = trickResult(
      [
        play('player', c('hearts', 'J')), // trump J — top card
        play('partner', c('hearts', '9')),
        play('oppL', c('hearts', 'A')),
        play('oppR', c('hearts', 'K')),
      ],
      'hearts',
      'hearts',
      true,
    );
    expect(r.winner).toBe('player');
  });

  it('pre-reveal trump played as led suit plays as face suit, no reveal triggered', () => {
    const r = trickResult(
      [
        play('player', c('hearts', 'Q')), // leader plays trump as face suit
        play('partner', c('hearts', 'K')),
        play('oppL', c('hearts', 'A')),
        play('oppR', c('hearts', '7')),
      ],
      'hearts',
      'hearts',
      false,
    );
    expect(r.winner).toBe('oppL');
    expect(r.revealedDuringTrick).toBe(false);
  });

  it('already-revealed trump plays as trump even when led suit', () => {
    const r = trickResult(
      [
        play('player', c('hearts', 'Q')),
        play('partner', c('hearts', 'J')), // top card in 28 order
        play('oppL', c('hearts', 'A')),
        play('oppR', c('hearts', '7')),
      ],
      'hearts',
      'hearts',
      true,
    );
    expect(r.winner).toBe('partner');
  });

  it('off-suit non-trump cards cannot win', () => {
    const r = trickResult(
      [
        play('player', c('clubs', '7')),
        play('partner', c('diamonds', 'A')), // off-suit, non-trump: cannot win
        play('oppL', c('clubs', '8')),
        play('oppR', c('spades', 'A')), // off-suit, non-trump: cannot win
      ],
      'clubs',
      'hearts',
      false,
    );
    expect(r.winner).toBe('oppL');
  });
});

// ---- follow-suit / legalPlays ----

function playingStateBase(overrides: Partial<GameState> = {}): GameState {
  const base = initial('play');
  return {
    ...base,
    phase: 'playing',
    turn: 'partner',
    hands: {
      player: [],
      partner: [],
      oppL: [],
      oppR: [],
    },
    bid: {
      ...base.bid,
      winningBidder: 'player',
      winningBid: 14,
    },
    trump: { suit: 'hearts', setBy: 'player', revealed: false },
    currentTrick: null,
    ...overrides,
  };
}

describe('follow-suit (legalPlays)', () => {
  it('must follow led suit when holding any card of that suit', () => {
    const state = playingStateBase({
      hands: {
        player: [],
        partner: [c('clubs', 'A'), c('hearts', 'J'), c('spades', '7'), c('diamonds', 'Q')],
        oppL: [],
        oppR: [],
      },
      currentTrick: {
        leader: 'player',
        plays: [play('player', c('clubs', '8'))],
        ledSuit: 'clubs',
        winner: null,
        pointsCaptured: 0,
        revealedAtStart: false,
      },
    });
    const legal = legalPlays(state, 'partner');
    expect(legal.map((x) => x.id)).toEqual(['c-A']);
  });

  it('may play any card when void of led suit', () => {
    const state = playingStateBase({
      hands: {
        player: [],
        partner: [c('hearts', 'J'), c('spades', '7'), c('diamonds', 'Q')],
        oppL: [],
        oppR: [],
      },
      currentTrick: {
        leader: 'player',
        plays: [play('player', c('clubs', '8'))],
        ledSuit: 'clubs',
        winner: null,
        pointsCaptured: 0,
        revealedAtStart: false,
      },
    });
    const legal = legalPlays(state, 'partner');
    expect(legal).toHaveLength(3);
  });

  it('may play any card when leading a new trick (trump revealed)', () => {
    const state = playingStateBase({
      turn: 'player',
      hands: {
        player: [c('clubs', 'A'), c('hearts', 'J')],
        partner: [],
        oppL: [],
        oppR: [],
      },
      // Trump revealed here so the concealed-trump lead restriction doesn't
      // apply — this test is about the general leading-is-unrestricted rule.
      trump: { suit: 'hearts', setBy: 'player', revealed: true },
      currentTrick: null,
    });
    const legal = legalPlays(state, 'player');
    expect(legal).toHaveLength(2);
  });
});

// ---- ask-for-trump ----

describe('canAskForTrump', () => {
  const baseWithLed = (
    seat: SeatId,
    hand: Card[],
    overrides: Partial<GameState> = {},
  ): GameState =>
    playingStateBase({
      turn: seat,
      hands: {
        player: [],
        partner: seat === 'partner' ? hand : [],
        oppL: seat === 'oppL' ? hand : [],
        oppR: seat === 'oppR' ? hand : [],
      },
      currentTrick: {
        leader: 'player',
        plays: [play('player', c('clubs', '8'))],
        ledSuit: 'clubs',
        winner: null,
        pointsCaptured: 0,
        revealedAtStart: false,
      },
      ...overrides,
    });

  it('legal when void of led suit, trump unrevealed, and not bid winner', () => {
    const state = baseWithLed('partner', [c('hearts', 'J'), c('spades', '7')]);
    expect(canAskForTrump(state, 'partner')).toBe(true);
  });

  it('illegal when can follow led suit', () => {
    const state = baseWithLed('partner', [c('clubs', '7'), c('hearts', 'J')]);
    expect(canAskForTrump(state, 'partner')).toBe(false);
  });

  it('illegal when trump already revealed', () => {
    const state = baseWithLed('partner', [c('hearts', 'J')], {
      trump: { suit: 'hearts', setBy: 'player', revealed: true },
    });
    expect(canAskForTrump(state, 'partner')).toBe(false);
  });

  it('illegal for the bid winner', () => {
    const state = baseWithLed('partner', [c('hearts', 'J')], {
      bid: {
        ...playingStateBase().bid,
        winningBidder: 'partner',
        winningBid: 14,
      },
    });
    expect(canAskForTrump(state, 'partner')).toBe(false);
  });

  it('illegal when already asked this trick', () => {
    const state = baseWithLed('partner', [c('hearts', 'J')], {
      awaitingPlayAfterAsk: 'partner',
    });
    expect(canAskForTrump(state, 'partner')).toBe(false);
  });
});

describe('ASK_FOR_TRUMP action + post-ask legalPlays', () => {
  it('reveals trump, sets awaitingPlayAfterAsk, and forces trump play if held', () => {
    let state = playingStateBase({
      turn: 'partner',
      hands: {
        player: [],
        partner: [c('hearts', 'J'), c('spades', '7'), c('diamonds', 'Q')],
        oppL: [],
        oppR: [],
      },
      currentTrick: {
        leader: 'player',
        plays: [play('player', c('clubs', '8'))],
        ledSuit: 'clubs',
        winner: null,
        pointsCaptured: 0,
        revealedAtStart: false,
      },
    });
    state = reduce(state, { type: 'ASK_FOR_TRUMP', seat: 'partner' });
    expect(state.trump.revealed).toBe(true);
    expect(state.awaitingPlayAfterAsk).toBe('partner');
    const legal = legalPlays(state, 'partner');
    expect(legal.map((x) => x.id)).toEqual(['h-J']); // only the trump heart.
  });

  it('post-ask with no trump in hand: any card is legal', () => {
    let state = playingStateBase({
      turn: 'partner',
      hands: {
        player: [],
        partner: [c('spades', '7'), c('diamonds', 'Q')],
        oppL: [],
        oppR: [],
      },
      currentTrick: {
        leader: 'player',
        plays: [play('player', c('clubs', '8'))],
        ledSuit: 'clubs',
        winner: null,
        pointsCaptured: 0,
        revealedAtStart: false,
      },
    });
    state = reduce(state, { type: 'ASK_FOR_TRUMP', seat: 'partner' });
    const legal = legalPlays(state, 'partner');
    expect(legal).toHaveLength(2);
  });
});

// ---- invalid hand / redeal ----

describe('teamTrumpCount + invalid-hand redeal', () => {
  it('counts only the specified team', () => {
    const hands: Record<SeatId, Card[]> = {
      player: [c('hearts', 'A'), c('clubs', '9')],
      partner: [c('hearts', '7'), c('diamonds', 'K')],
      oppL: [c('spades', 'J'), c('diamonds', 'Q')],
      oppR: [c('clubs', 'A'), c('clubs', 'K')],
    };
    expect(teamTrumpCount(hands, 'us', 'hearts')).toBe(2);
    expect(teamTrumpCount(hands, 'them', 'hearts')).toBe(0);
    expect(teamTrumpCount(hands, 'them', 'clubs')).toBe(2);
  });

  it('SET_TRUMP: rejects a suit not present in bid winner\'s hand', () => {
    // Drive to awaitingTrumpSet via bidding.
    let s = dealt('invalid-suit');
    s = reduce(s, { type: 'PLACE_BID', seat: 'player', bid: 14 });
    s = reduce(s, { type: 'PASS_BID', seat: 'partner' });
    s = reduce(s, { type: 'PASS_BID', seat: 'oppL' });
    s = reduce(s, { type: 'PASS_BID', seat: 'oppR' });
    expect(s.phase).toBe('awaitingTrumpSet');
    // Pick a suit the player definitely does NOT hold.
    const held = new Set(s.hands.player.map((x) => x.suit));
    const missing = (['spades', 'hearts', 'diamonds', 'clubs'] as Suit[]).find(
      (x) => !held.has(x),
    );
    if (missing !== undefined) {
      const r = reduce(s, { type: 'SET_TRUMP', seat: 'player', suit: missing });
      expect(r.phase).toBe('awaitingTrumpSet');
      expect(r.trump.suit).toBeNull();
    }
  });

  it('SET_TRUMP: happy path transitions to playing with trump hidden', () => {
    let s = dealt('happy-trump');
    s = reduce(s, { type: 'PLACE_BID', seat: 'player', bid: 14 });
    s = reduce(s, { type: 'PASS_BID', seat: 'partner' });
    s = reduce(s, { type: 'PASS_BID', seat: 'oppL' });
    s = reduce(s, { type: 'PASS_BID', seat: 'oppR' });
    const suit = s.hands.player[0]!.suit;
    const r = reduce(s, { type: 'SET_TRUMP', seat: 'player', suit });
    expect(r.phase).toBe('playing');
    expect(r.trump.suit).toBe(suit);
    expect(r.trump.setBy).toBe('player');
    expect(r.trump.revealed).toBe(false);
    expect(r.turn).toBe('player');
    // After trump set every seat has 8 cards.
    for (const seat of ['player', 'partner', 'oppL', 'oppR'] as const) {
      expect(r.hands[seat]).toHaveLength(8);
    }
  });

  it('redeals with a new seed when bid winner\'s team has zero trump (pure helper)', () => {
    // teamTrumpCount is what drives the redeal decision in setTrump.
    const hands: Record<SeatId, Card[]> = {
      player: [c('clubs', '7')],
      partner: [c('clubs', '8')],
      oppL: [c('hearts', 'A')],
      oppR: [c('hearts', 'J')],
    };
    expect(teamTrumpCount(hands, 'us', 'hearts')).toBe(0);
  });
});

// ---- legalActions in later phases ----

describe('legalActions across phases', () => {
  it('awaitingTrumpSet: one SET_TRUMP per distinct suit held by the bidder', () => {
    let s = dealt('la-trump');
    s = reduce(s, { type: 'PLACE_BID', seat: 'player', bid: 14 });
    s = reduce(s, { type: 'PASS_BID', seat: 'partner' });
    s = reduce(s, { type: 'PASS_BID', seat: 'oppL' });
    s = reduce(s, { type: 'PASS_BID', seat: 'oppR' });
    const suits = new Set(s.hands.player.map((x) => x.suit));
    const acts = legalActions(s, 'player');
    expect(acts.every((a) => a.type === 'SET_TRUMP')).toBe(true);
    expect(acts).toHaveLength(suits.size);
  });

  it('playing: offers PLAY_CARD for each legal card', () => {
    const state = playingStateBase({
      turn: 'player',
      hands: {
        player: [c('clubs', 'A'), c('hearts', 'J')],
        partner: [],
        oppL: [],
        oppR: [],
      },
      trump: { suit: 'hearts', setBy: 'player', revealed: true },
      currentTrick: null,
    });
    const acts = legalActions(state, 'player');
    expect(acts.filter((a) => a.type === 'PLAY_CARD')).toHaveLength(2);
    // player is bid winner in our base → cannot ask for trump.
    expect(acts.some((a) => a.type === 'ASK_FOR_TRUMP')).toBe(false);
  });
});

// ---- concealed-trump lead restriction ----

describe('concealed-trump lead restriction', () => {
  const leadingAs = (seat: SeatId, overrides: Partial<GameState>): GameState =>
    playingStateBase({
      turn: seat,
      currentTrick: null,
      bid: {
        ...playingStateBase().bid,
        winningBidder: 'player',
        winningBid: 14,
      },
      trump: { suit: 'hearts', setBy: 'player', revealed: false },
      ...overrides,
    });

  it('bid winner leading, concealed trump, mixed hand → legal excludes trump', () => {
    const state = leadingAs('player', {
      hands: {
        player: [c('hearts', 'A'), c('clubs', 'K'), c('spades', '7'), c('diamonds', '9')],
        partner: [],
        oppL: [],
        oppR: [],
      },
    });
    const legal = legalPlays(state, 'player');
    expect(legal.map((x) => x.id).sort()).toEqual(['c-K', 'd-9', 's-7']);
    expect(legal.some((x) => x.suit === 'hearts')).toBe(false);
  });

  it('bid winner leading, concealed trump, all-trump hand → forced to lead trump', () => {
    const state = leadingAs('player', {
      hands: {
        player: [c('hearts', 'A'), c('hearts', 'K'), c('hearts', '9')],
        partner: [],
        oppL: [],
        oppR: [],
      },
    });
    const legal = legalPlays(state, 'player');
    expect(legal).toHaveLength(3);
    expect(legal.every((x) => x.suit === 'hearts')).toBe(true);
  });

  it('playing the forced trump lead sets trump.revealed = true', () => {
    let state = leadingAs('player', {
      hands: {
        player: [c('hearts', 'A'), c('hearts', 'K'), c('hearts', '9')],
        partner: [c('spades', '7'), c('clubs', 'Q'), c('diamonds', 'J'), c('spades', '8')],
        oppL: [c('spades', 'A'), c('clubs', '7'), c('diamonds', '7'), c('spades', 'J')],
        oppR: [c('clubs', '9'), c('clubs', 'A'), c('diamonds', '10'), c('spades', '10')],
      },
    });
    state = reduce(state, { type: 'PLAY_CARD', seat: 'player', cardId: 'h-9' });
    expect(state.trump.revealed).toBe(true);
    expect(state.currentTrick?.plays).toHaveLength(1);
  });

  it('bid winner following (not leading) with concealed trump → unrestricted', () => {
    const state = playingStateBase({
      turn: 'partner',
      hands: {
        player: [],
        partner: [c('hearts', 'J'), c('spades', '7')],
        oppL: [],
        oppR: [],
      },
      bid: {
        ...playingStateBase().bid,
        winningBidder: 'partner',
        winningBid: 14,
      },
      trump: { suit: 'hearts', setBy: 'partner', revealed: false },
      currentTrick: {
        leader: 'player',
        plays: [play('player', c('clubs', '8'))],
        ledSuit: 'clubs',
        winner: null,
        pointsCaptured: 0,
        revealedAtStart: false,
      },
    });
    // Partner is the bid winner, void of clubs. Concealed-lead restriction
    // applies ONLY to leading, so following/discarding remains unrestricted.
    const legal = legalPlays(state, 'partner');
    expect(legal).toHaveLength(2);
  });

  it('bid winner leading with revealed trump → unrestricted', () => {
    const state = leadingAs('player', {
      hands: {
        player: [c('hearts', 'A'), c('clubs', 'K'), c('spades', '7')],
        partner: [],
        oppL: [],
        oppR: [],
      },
      trump: { suit: 'hearts', setBy: 'player', revealed: true },
    });
    const legal = legalPlays(state, 'player');
    expect(legal).toHaveLength(3);
  });

  it('non-bid-winner leading with concealed trump → unrestricted (they do not know trump)', () => {
    const state = leadingAs('partner', {
      hands: {
        player: [],
        partner: [c('hearts', 'A'), c('clubs', 'K'), c('spades', '7')],
        oppL: [],
        oppR: [],
      },
      bid: {
        ...playingStateBase().bid,
        winningBidder: 'player',
        winningBid: 14,
      },
      trump: { suit: 'hearts', setBy: 'player', revealed: false },
    });
    const legal = legalPlays(state, 'partner');
    expect(legal).toHaveLength(3);
  });
});

// ---- assertLegalAction: loud-throw contract ----
//
// Early warning for archetype/loop bugs. If any dispatch path stops respecting
// legalActions, these tests go red before the symptom shows up in a browser
// as a stalled AI. Do not relax these — that's the point.

describe('assertLegalAction throws on illegal actions', () => {
  it('PLAY_CARD that violates follow-suit throws', () => {
    const state = playingStateBase({
      turn: 'player',
      hands: {
        player: [c('clubs', '7'), c('hearts', 'A')],
        partner: [],
        oppL: [],
        oppR: [],
      },
      trump: { suit: 'hearts', setBy: 'player', revealed: true },
      currentTrick: {
        leader: 'partner',
        plays: [play('partner', c('clubs', '8'))],
        ledSuit: 'clubs',
        winner: null,
        pointsCaptured: 0,
        revealedAtStart: true,
      },
    });
    expect(() =>
      assertLegalAction(state, { type: 'PLAY_CARD', seat: 'player', cardId: 'h-A' }),
    ).toThrow(/illegal PLAY_CARD/);
  });

  it('PLAY_CARD that violates concealed-trump-lead restriction throws', () => {
    const state = playingStateBase({
      turn: 'player',
      hands: {
        player: [c('hearts', 'A'), c('clubs', 'K'), c('spades', '7')],
        partner: [],
        oppL: [],
        oppR: [],
      },
      trump: { suit: 'hearts', setBy: 'player', revealed: false },
      currentTrick: null,
    });
    // Leading with trump while concealed and holding non-trump is illegal.
    expect(() =>
      assertLegalAction(state, { type: 'PLAY_CARD', seat: 'player', cardId: 'h-A' }),
    ).toThrow(/illegal PLAY_CARD/);
  });

  it('PLACE_BID that violates the tier-jump rule throws', () => {
    let s = dealt('assert-bid');
    s = reduce(s, { type: 'PLACE_BID', seat: 'player', bid: 14 });
    // partner (same team) trying to bid 15 — same tier, illegal.
    expect(() =>
      assertLegalAction(s, { type: 'PLACE_BID', seat: 'partner', bid: 15 }),
    ).toThrow(/illegal PLACE_BID/);
  });

  it('SET_TRUMP for a suit not held by the bidder throws', () => {
    let s = dealt('assert-trump');
    s = reduce(s, { type: 'PLACE_BID', seat: 'player', bid: 14 });
    s = reduce(s, { type: 'PASS_BID', seat: 'partner' });
    s = reduce(s, { type: 'PASS_BID', seat: 'oppL' });
    s = reduce(s, { type: 'PASS_BID', seat: 'oppR' });
    const held = new Set(s.hands.player.map((x) => x.suit));
    const missing = (['spades', 'hearts', 'diamonds', 'clubs'] as Suit[]).find(
      (x) => !held.has(x),
    );
    if (missing !== undefined) {
      expect(() =>
        assertLegalAction(s, { type: 'SET_TRUMP', seat: 'player', suit: missing }),
      ).toThrow(/illegal SET_TRUMP/);
    }
  });

  it('PLAY_CARD out of turn throws', () => {
    const state = playingStateBase({
      turn: 'player',
      hands: {
        player: [c('clubs', 'A')],
        partner: [c('clubs', '8')],
        oppL: [],
        oppR: [],
      },
      trump: { suit: 'hearts', setBy: 'player', revealed: true },
      currentTrick: null,
    });
    expect(() =>
      assertLegalAction(state, { type: 'PLAY_CARD', seat: 'partner', cardId: 'c-8' }),
    ).toThrow(/illegal PLAY_CARD for partner/);
  });

  it('does not throw for internal actions (DEAL / RESOLVE_TRICK / END_ROUND)', () => {
    const state = initial('x');
    expect(() => assertLegalAction(state, { type: 'DEAL', seed: 'x' })).not.toThrow();
    expect(() => assertLegalAction(state, { type: 'RESOLVE_TRICK' })).not.toThrow();
    expect(() => assertLegalAction(state, { type: 'END_ROUND' })).not.toThrow();
  });
});
