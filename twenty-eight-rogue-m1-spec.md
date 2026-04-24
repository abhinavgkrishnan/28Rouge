# project: twenty-eight-rogue (working title)

## what we're building
a web-based single-player roguelike adaptation of the indian card game twenty-eight (28). this is milestone 1 of a much larger project. the architecture MUST support future additions without restructure: ante/run meta, 7-stack HP, jokers, shop, card enhancements, scoring modifiers, multiple partner archetypes, multiple opponent archetypes, play-modes (slap, face-down, sacrifice), trump variants, daily seeded challenges.

milestone 1 scope is intentionally tiny: one full hand of 28 played end-to-end against deterministic opponents and one partner, with a bid-resolution screen. NOTHING ELSE. no ante, no hp, no shop, no jokers, no persistence.

do NOT implement out-of-scope features. do NOT add "nice to haves." follow the architecture exactly.

## tech stack (non-negotiable)
- vite + typescript (strict mode, no `any`, no `@ts-ignore`)
- pixi.js v8 for rendering
- zustand for ui-facing state (NOT for game logic state)
- seedrandom for deterministic rng
- vitest for unit tests
- pnpm

no other dependencies without asking. no react, no redux, no css frameworks. plain css modules for the few non-canvas ui screens.

## architecture (non-negotiable)

three strict layers. violating the boundary = reject.

### layer 1: core engine (`src/engine/`)
pure, deterministic, zero io, zero dom, zero pixi. this is the only place game rules live.

- pure functions only. `(state, action) => newState`. immutable state.
- no classes with mutable state. types + functions.
- no `Date.now()`, no `Math.random()`. all randomness via a seeded rng passed into reducers.
- fully unit-testable without a browser.
- exports: types, reducer, selectors, rng factory.

### layer 2: content (`src/content/`)
data definitions for partner archetypes, opponent archetypes, decks. content declares behavior via small typed hook interfaces the engine calls. content is DATA + small pure decision functions. no rendering. no state mutation outside the hook signature.

for m1 we need exactly:
- `decks/standard28.ts` — the 32-card deck (A, K, Q, J, 10, 9, 8, 7 × 4 suits)
- `partners/steady.ts` — one partner archetype (behavior described below)
- `opponents/basic.ts` — one opponent archetype used for both opponents

### layer 3: presentation (`src/render/` and `src/ui/`)
- `render/` = pixi scene, card sprites, trick animations. subscribes to engine state, renders. NEVER mutates engine state directly — only dispatches actions.
- `ui/` = non-canvas html screens: bid screen, trump-set screen, round-end screen. also subscribes to engine state, dispatches actions.

the layer rule, stated once:
**engine knows nothing about rendering. rendering knows nothing about engine internals beyond public types and the reducer.**

## engine types (implement exactly)

```ts
// src/engine/types.ts

export type Suit = 'spades' | 'hearts' | 'diamonds' | 'clubs';
export type Rank = 'A' | 'K' | 'Q' | 'J' | '10' | '9' | '8' | '7';

export interface Card {
  id: string;          // stable unique id, e.g. "s-A", "h-9"
  suit: Suit;
  rank: Rank;
}

export type SeatId = 'player' | 'partner' | 'oppL' | 'oppR';
export type TeamId = 'us' | 'them';

export const TEAM_OF: Record<SeatId, TeamId> = {
  player: 'us', partner: 'us', oppL: 'them', oppR: 'them',
};

export type Phase =
  | 'dealing'
  | 'bidding'       // min 14, outbid opp by +1, outbid partner requires tier jump (>=20 if partner bid <20; >=24 if partner bid 20-23 etc per tiered rule — document precisely in code comment)
  | 'awaitingTrumpSet'    // bid winner sets trump secretly
  | 'playing'
  | 'roundEnd';

export interface TrickCardPlay {
  seat: SeatId;
  card: Card;
}

export interface Trick {
  leader: SeatId;
  plays: TrickCardPlay[];     // in play order
  ledSuit: Suit | null;       // null until first play
  winner: SeatId | null;      // set when all 4 played
  pointsCaptured: number;     // sum of card point values
}

export interface BidState {
  currentBid: number | null;    // null = no bid yet
  currentBidder: SeatId | null;
  passes: SeatId[];             // seats that have passed
  winningBid: number | null;
  winningBidder: SeatId | null;
}

export interface GameState {
  seed: string;
  phase: Phase;
  hands: Record<SeatId, Card[]>;   // face-down to other seats; engine holds all
  initialHands: Record<SeatId, Card[]>;  // for replay/debug
  trump: {
    suit: Suit | null;
    setBy: SeatId | null;
    revealed: boolean;
  };
  bid: BidState;
  tricks: Trick[];
  currentTrick: Trick | null;
  turn: SeatId | null;
  scores: Record<TeamId, number>;   // point-card points captured this round
  roundResult: {
    bidderTeam: TeamId;
    bid: number;
    pointsCaptured: number;
    hit: boolean;
  } | null;
  // milestone 1 ends here. do not add more fields.
}

export type Action =
  | { type: 'DEAL'; seed: string }
  | { type: 'PLACE_BID'; seat: SeatId; bid: number }
  | { type: 'PASS_BID'; seat: SeatId }
  | { type: 'SET_TRUMP'; seat: SeatId; suit: Suit }
  | { type: 'PLAY_CARD'; seat: SeatId; cardId: string }
  | { type: 'ASK_FOR_TRUMP'; seat: SeatId }
  | { type: 'RESOLVE_TRICK' }    // called internally after 4 plays
  | { type: 'END_ROUND' };

export interface Engine {
  initial(seed: string): GameState;
  reduce(state: GameState, action: Action): GameState;
  legalActions(state: GameState, seat: SeatId): Action[];
}
```

## rules to implement (28, standard)

### deck
32 cards. point values:
- J = 3 points
- 9 = 2 points
- A = 1 point
- 10 = 1 point
- K, Q, 8, 7 = 0 points

total deck points = (3+2+1+1) × 4 = 28. hence the name.

### deal
- shuffle deck with seeded rng
- deal 4 cards each to all 4 seats (first batch)
- phase → bidding

### bidding
- minimum bid is 14. maximum is 28.
- turn order: player, partner, oppL, oppR (cyclical, start with player for m1)
- on your turn: bid (must be strictly higher than currentBid) or pass
- outbid rule:
  - outbidding opponent (other team): must exceed current bid by at least 1
  - outbidding partner (same team): must jump to the NEXT TIER. tiers are `[14..19]`, `[20..23]`, `[24..28]`. if partner's bid is in tier T, your bid must be in tier T+1 or higher.
- bidding ends when 3 seats have passed. last bidder wins.
- if everyone passes, minimum bidder at seat-order priority takes it at 14 — for m1 just force the player to bid 14 minimum if all else passes (document this as a placeholder; will change later)
- winning bidder becomes bid winner. phase → awaitingTrumpSet.

### trump set
- bid winner deals remaining 4 cards to all seats (each seat now has 8)
- bid winner secretly designates one card from their hand as the trump indicator. the SUIT of that card is trump. the card stays in their hand and can be played normally. trump.suit is known to engine but trump.revealed = false.
- phase → playing. turn = bid winner (they lead first trick).

### playing a trick
- leader plays any card. ledSuit = that card's suit.
- other seats in turn order (clockwise: player → partner → oppL → oppR... for m1 just cycle from leader).
- follow-suit rule: if you have a card of ledSuit, you must play one UNLESS trump is unrevealed and you want to ask for trump (see below).
- if you have no card of ledSuit, you may play any card (including trump).
- when a trump card is played while trump is unrevealed: it reveals trump (`trump.revealed = true`) from this trick forward. for THIS trick, the played trump counts as trump (beats non-trumps of ledSuit).
- before trump is revealed, trump cards play as their face suit. so if trump is hearts and someone plays a heart off-suit, trump activates.

### ask-for-trump
- only legal if: trump is unrevealed AND you cannot follow ledSuit AND you are not the bid winner (bid winner knows trump, no need).
- effect: trump is revealed. the asker is then REQUIRED to play a trump card if they have one. if they have no trump, they play any card.
- this is an action. `ASK_FOR_TRUMP` → engine reveals trump, then waits for `PLAY_CARD` from same seat. add transient state to `currentTrick` if needed, or a top-level `awaitingPlayAfterAsk: SeatId | null`.

### trick winner
- if any trump played: highest trump wins (A > K > Q > J > 10 > 9 > 8 > 7 — note: in some 28 variants J is highest of trump; for m1 use STANDARD rank order A-high. leave a comment flagging this as configurable per variant later).
- else: highest card of ledSuit wins.
- winner's TEAM gets the points from captured cards.
- winner leads next trick.

### round end
- after 8 tricks, sum `scores['us']` vs `scores['them']`.
- hit = bidderTeam's captured points >= bid.
- populate `roundResult`. phase → roundEnd.
- m1: no hp changes, no ante, just show result screen.

### invalid-hand rule
- if after trump set, the bid winner's TEAM collectively has zero cards of trump suit, the hand is invalid → redeal with new seed. log this as an engine event. (edge case, rare, but traditional 28 rule — implement now, it's trivial and will be painful to add later.)

## ai contracts (content layer)

ai seats (partner, oppL, oppR) decide via archetype hooks. an archetype is a set of pure functions the engine calls when it's that seat's turn.

```ts
// src/content/archetype.ts
export interface Archetype {
  id: string;
  decideBid(ctx: BiddingCtx): number | 'pass';
  decideTrumpSuit(ctx: TrumpSetCtx): Suit;   // only called if this seat wins bid
  decidePlay(ctx: PlayCtx): Card;            // returns a card from own hand
  decideAskForTrump(ctx: AskCtx): boolean;   // only called when legal to ask
}
```

the context objects contain ONLY information that seat can legally see (their own hand, revealed trump if revealed, cards played so far, bids so far). engine enforces information hiding — do not pass the full GameState to archetype functions. write a `buildCtxFor(seat, state)` helper in engine that strips hidden info.

### m1 archetypes

**steady partner** (`src/content/partners/steady.ts`):
- bids only if holds ≥2 point cards (J, 9, A, 10). bid value = 14 + (point_count - 2), capped at 19. never bids higher tier.
- on decideTrumpSuit: picks longest suit in hand, ties broken by total point value.
- on decidePlay: plays lowest-point card of led suit if must follow. if void: discards lowest-point off-suit. never trumps opponent tricks. never asks for trump.
- on decideAskForTrump: false.

**basic opponent** (`src/content/opponents/basic.ts`):
- bids if holds ≥3 point cards. bid value = 14 + (point_count - 3), capped at 22 (will raise tier to 20-23 if needed). tie-breaking deterministic by hand hash.
- on decideTrumpSuit: longest suit, ties by point value.
- on decidePlay: if leading and holds a jack, leads a suit where it holds the jack. if following: plays lowest winning card if it can win the trick, else lowest losing card. when void of led suit and trump is unrevealed: plays lowest off-suit.
- on decideAskForTrump: asks if holds any trump candidate AND void of led suit. (can't actually "know" trump suit; the rule is "ask when void"). returns true when void.

these are deterministic given the same information set. write them as pure functions.

## presentation spec

### style tokens (`src/render/tokens.ts`)
declare as typescript constants AND mirror to css custom properties:
```ts
export const PALETTE = {
  cardWhite: '#f4ebd0',
  cardBlack: '#1a1410',
  suitRed: '#b33a2a',
  suitBlack: '#1a1410',
  accentAmber: '#e8a23a',
  accentBlue: '#3a6ea8',
  bgDark: '#2a2420',
  bgFelt: '#3d5a4a',
  highlight: '#f4d35e',
} as const;

export const PIXEL_SCALE = 3;  // integer scale for pixel art
export const CARD_W = 48;      // base pixel size
export const CARD_H = 64;
```

nearest-neighbor filtering on pixi stage. no anti-aliasing. no blur filters. no bezier curves — straight lines and rectangles only.

### render structure
- `render/Stage.ts` — pixi application, root containers
- `render/CardSprite.ts` — one card, renders from a Card object
- `render/HandLayout.ts` — lays out a seat's hand (fanned for player, face-down stacks for others)
- `render/TrickArea.ts` — center area where current trick's 4 cards appear
- `render/SeatLabels.ts` — seat name + current bid chip

### m1 placeholder art
programmer art only: card = white rect, black border, rank + suit glyph in corner using a bitmap font (use `bitmap-font` package or hand-roll a simple 5×7 font — render via pixi text with nearestNeighbor). unicode suit glyphs ♠♥♦♣ are fine for m1. DO NOT spend time on art. layout and animation matter; art is placeholder.

### screens (`src/ui/`)
plain html/css, not pixi:
- bid screen — shows player's 4 cards (render via small pixi viewport or dom), current bid state, "bid N" buttons for legal values, "pass" button
- trump set screen — shown only if player wins bid. player clicks a card in their hand; that card's suit becomes trump.
- round end screen — shows team scores, bid, hit/miss, "new hand" button that reseeds and restarts

### flow
1. boot → `engine.initial(seed)` → dispatch DEAL
2. bidding screen shown during phase='bidding'. ai seats auto-bid on a short timer (500ms) so player sees the sequence
3. if player wins bid, trump-set screen. else, engine auto-sets ai trump, phase advances
4. pixi table shown during phase='playing'. player clicks own card to play. ai plays automatically on short timer. trick resolution animates (cards slide to winner's side).
5. round end screen. "new hand" → new seed → DEAL.

## file layout

```
src/
  engine/
    types.ts
    deck.ts          // deck creation, shuffle (seeded)
    rules.ts         // legalActions, trick winner, follow-suit logic
    reducer.ts       // the big switch
    selectors.ts     // derived values for UI (e.g. legalBidsFor(seat))
    ctx.ts           // buildCtxFor(seat, state)
    index.ts         // public api
  content/
    archetype.ts     // interface
    partners/
      steady.ts
    opponents/
      basic.ts
    decks/
      standard28.ts
  render/
    tokens.ts
    Stage.ts
    CardSprite.ts
    HandLayout.ts
    TrickArea.ts
    SeatLabels.ts
  ui/
    BidScreen.ts     // plain ts+html, no react; use template functions
    TrumpScreen.ts
    RoundEndScreen.ts
    styles.css
  app/
    store.ts         // zustand store wrapping engine state + dispatch
    loop.ts          // game loop: advance ai turns, dispatch appropriate actions
    main.ts          // entry
  test/
    engine.test.ts
    rules.test.ts
    archetype.test.ts
```

## tests (required for m1)

write vitest tests for:
- deck: 32 cards, correct point values, deterministic shuffle from seed
- bidding: tier-jump rule, outbid opp by 1 rule, pass resolution
- trick winner: trump beats non-trump, led suit comparison, trump order
- follow-suit: must follow if able, may trump if void
- ask-for-trump: legal only when void + unrevealed + not bid winner, forces trump play after reveal if held
- invalid hand: bidder team void of trump → redeal
- full round replay: given seed X, sequence of actions reproduces same final state

engine must pass 100% tests. rendering/ui tests not required for m1.

## acceptance criteria for m1

running `pnpm dev`:
1. page loads, shows bid screen with player's 4 cards visible
2. player can bid or pass; ai seats auto-bid with visible sequence
3. if player wins, trump-set screen appears; clicking a card sets trump
4. card table appears with 4 seats, player's hand face-up, others face-down
5. player clicks a card; it plays to trick area; ai seats follow in order
6. illegal plays are rejected (button disabled or click ignored with console warn)
7. trick resolves with simple animation; winner visible
8. 8 tricks play out; round-end screen shows bid/score/hit-miss
9. "new hand" restarts with new seed
10. URL query param `?seed=XXX` reproduces the same deal

## things explicitly NOT in m1

don't build these. if they feel necessary, stop and ask:
- 7-stack / hp / jokers
- antes, runs, progression
- shop, skills, card modifiers
- play-modes (slap, face-down, sacrifice)
- multiple partners or opponents
- sound, music
- polished art
- persistence, save games
- animations beyond basic card movement
- mobile layout (desktop-first is fine)

## first deliverable

do NOT implement everything at once. deliver in this order, pausing after each for me to review:

1. project scaffold: vite + ts + pixi installed, folder structure, empty files, tsconfig strict, vitest configured. `pnpm dev` serves a blank page. `pnpm test` runs zero tests successfully.
2. engine types + deck + seeded shuffle + tests passing.
3. engine bidding phase + archetype interface + steady/basic archetypes + tests.
4. engine trump set + playing phase + trick resolution + ask-for-trump + invalid-hand + tests.
5. render layer: pixi stage, card sprite, hand layout, trick area. no interactivity yet; just render a fixed state.
6. ui layer: bid screen, trump screen, round end screen.
7. app glue: store, loop, wire player input and ai auto-play with timers.
8. acceptance pass: walk through all 10 acceptance criteria.

after each numbered step, report what you built, run tests, and wait for "continue."

do not skip ahead. do not bundle steps. do not add features. when in doubt, stop and ask.
