import { canAskForTrump, cardPoints, legalPlays, trickResult } from '../engine';
import type { Card, GameState } from '../engine/types';
import { createStage, renderState, type RenderStage } from '../render/Stage';
import { applyPaletteToCss, computeOptimalScale, setPixelScale } from '../render/tokens';
import { createBidScreen } from '../ui/BidScreen';
import { createDevPanel } from '../ui/DevPanel';
import { createRoundEndScreen } from '../ui/RoundEndScreen';
import { createTrumpScreen } from '../ui/TrumpScreen';
import '../ui/styles.css';
import { isHumanTurn, startLoop } from './loop';
import { gameStore } from './store';

function readSeedFromUrl(): string | null {
  return new URLSearchParams(location.search).get('seed');
}

function newSeed(): string {
  return Math.random().toString(36).slice(2, 10);
}

function writeSeedToUrl(seed: string): void {
  const url = new URL(location.href);
  url.searchParams.set('seed', seed);
  history.replaceState(null, '', url);
}

function startNewHand(seed: string): void {
  writeSeedToUrl(seed);
  // reset puts the store in 'dealing' phase; the loop's tick subscriber
  // immediately dispatches DEAL with the same seed, so no double-DEAL.
  gameStore.getState().reset(seed);
}

interface MountedUi {
  uiRoot: HTMLDivElement;
  canvasRoot: HTMLDivElement;
  chrome: HTMLDivElement;
  askBtn: HTMLButtonElement;
  turnIndicator: HTMLDivElement;
  stage: RenderStage;
}

async function mountUi(host: HTMLElement): Promise<MountedUi> {
  const uiRoot = document.createElement('div');
  uiRoot.className = 'ui-root';
  host.append(uiRoot);

  const canvasRoot = document.createElement('div');
  canvasRoot.className = 'canvas-root';
  host.append(canvasRoot);

  const chrome = document.createElement('div');
  chrome.className = 'table-chrome';

  const turnIndicator = document.createElement('div');
  turnIndicator.className = 'turn-indicator';

  const askBtn = document.createElement('button');
  askBtn.type = 'button';
  askBtn.className = 'ask-btn';
  askBtn.textContent = 'ASK FOR TRUMP';
  askBtn.hidden = true;
  askBtn.addEventListener('click', () => {
    const live = gameStore.getState().state;
    if (!canAskForTrump(live, 'player')) return;
    gameStore.getState().dispatch({ type: 'ASK_FOR_TRUMP', seat: 'player' });
  });

  chrome.append(turnIndicator, askBtn);
  host.append(chrome);

  const stage = await createStage(canvasRoot);
  return { uiRoot, canvasRoot, chrome, askBtn, turnIndicator, stage };
}

const SEAT_DISPLAY = {
  player: 'YOU',
  partner: 'PARTNER',
  oppL: 'OPP L',
  oppR: 'OPP R',
} as const;

function turnText(state: GameState): string {
  if (state.phase === 'playing') {
    const t = state.currentTrick;
    if (t !== null && t.plays.length === 4 && t.ledSuit !== null) {
      const r = trickResult(t.plays, t.ledSuit, state.trump.suit, t.revealedAtStart);
      const pts = t.plays.reduce((s, p) => s + cardPoints(p.card), 0);
      return `${SEAT_DISPLAY[r.winner]} won this trick (+${pts} pts)`;
    }
    if (state.turn === 'player') return 'your turn — click a card';
    if (state.turn !== null) return `${SEAT_DISPLAY[state.turn]} thinking…`;
  }
  if (state.phase === 'awaitingTrumpSet') {
    if (state.bid.winningBidder === 'player') return 'choose a trump card';
    return `${state.bid.winningBidder !== null ? SEAT_DISPLAY[state.bid.winningBidder] : ''} setting trump…`;
  }
  return '';
}

async function boot(): Promise<void> {
  applyPaletteToCss();
  // Pick the largest integer scale that fits this viewport before creating
  // the pixi stage. Native canvas size will then equal its CSS size, so the
  // browser does no scaling — the canvas renders as crisp as the bid screen.
  setPixelScale(computeOptimalScale());

  const host = document.getElementById('app');
  if (host === null) throw new Error('missing #app');

  const ui = await mountUi(host);

  const bidScreen = createBidScreen({
    onPlaceBid: (bid) => gameStore.getState().dispatch({ type: 'PLACE_BID', seat: 'player', bid }),
    onPass: () => gameStore.getState().dispatch({ type: 'PASS_BID', seat: 'player' }),
  });
  const trumpScreen = createTrumpScreen({
    onPickTrump: (suit) => gameStore.getState().dispatch({ type: 'SET_TRUMP', seat: 'player', suit }),
  });
  const roundEndScreen = createRoundEndScreen({
    onNewHand: () => startNewHand(newSeed()),
  });
  const devPanel = createDevPanel();
  // Dev panel is always mounted below everything else; its checkbox drives
  // body visibility, so it survives phase transitions.
  host.append(devPanel.element);

  function render(state: GameState): void {
    bidScreen.update(state);
    trumpScreen.update(state);
    roundEndScreen.update(state);
    devPanel.update(state);

    const playable = state.phase === 'playing' && isHumanTurn(state)
      ? new Set(legalPlays(state, 'player').map((c) => c.id))
      : new Set<string>();

    renderState(ui.stage, state, {
      onPlayerCardClick: (cardId) => {
        const live = gameStore.getState().state;
        if (live.phase !== 'playing' || live.turn !== 'player') return;
        if (!legalPlays(live, 'player').some((c) => c.id === cardId)) {
          // eslint-disable-next-line no-console
          console.warn('[ui] illegal play ignored:', cardId);
          return;
        }
        gameStore.getState().dispatch({ type: 'PLAY_CARD', seat: 'player', cardId });
      },
      playerCardEnabled: (card: Card) => playable.has(card.id),
    });

    // Phase-driven mount: bidding screen and trump-set screen replace the
    // canvas; playing and roundEnd show the canvas with screens stacking on top.
    ui.uiRoot.replaceChildren();
    let showCanvas = true;
    if (state.phase === 'bidding') {
      ui.uiRoot.append(bidScreen.element);
      showCanvas = false;
    } else if (state.phase === 'awaitingTrumpSet' && state.bid.winningBidder === 'player') {
      ui.uiRoot.append(trumpScreen.element);
      showCanvas = false;
    } else if (state.phase === 'roundEnd') {
      ui.uiRoot.append(roundEndScreen.element);
      // Hands are empty after the last trick — hide the canvas so the round-end
      // screen is the whole viewport instead of stacking on top of an empty table.
      showCanvas = false;
    }
    ui.canvasRoot.style.display = showCanvas ? '' : 'none';
    ui.chrome.style.display = showCanvas ? '' : 'none';

    ui.turnIndicator.textContent = turnText(state);
    ui.askBtn.hidden = !canAskForTrump(state, 'player');
  }

  // Initialize the store BEFORE wiring subscribers + loop, so the very first
  // tick sees the chosen seed in 'dealing' phase and dispatches a single DEAL.
  const seed = readSeedFromUrl() ?? newSeed();
  writeSeedToUrl(seed);
  gameStore.getState().reset(seed);

  gameStore.subscribe(() => render(gameStore.getState().state));
  render(gameStore.getState().state);
  startLoop();
}

void boot();
