import type { GameState, Suit } from '../engine/types';
import { createScreenRoot, renderHtmlCard, type ScreenHandle } from './common';

export interface TrumpScreenProps {
  onPickTrump(suit: Suit): void;
}

export function createTrumpScreen(props: TrumpScreenProps): ScreenHandle {
  const root = createScreenRoot('trump');
  root.innerHTML = `
    <header class="screen__header">
      <h1>SET TRUMP</h1>
      <p class="screen__subtitle">pick any card — its suit becomes trump, hidden from the others</p>
    </header>
    <div class="trump-winbid"></div>
    <div class="trump-hand" aria-label="choose a trump card"></div>
  `;

  const winBid = root.querySelector<HTMLDivElement>('.trump-winbid')!;
  const handEl = root.querySelector<HTMLDivElement>('.trump-hand')!;

  function update(state: GameState): void {
    winBid.textContent =
      state.bid.winningBid !== null
        ? `you won the bid at ${state.bid.winningBid}`
        : '';

    handEl.replaceChildren();
    if (state.phase !== 'awaitingTrumpSet' || state.bid.winningBidder !== 'player') {
      return;
    }
    for (const card of state.hands.player) {
      handEl.append(
        renderHtmlCard(card, {
          onClick: () => props.onPickTrump(card.suit),
        }),
      );
    }
  }

  return {
    element: root,
    update,
    destroy() {
      root.remove();
    },
  };
}
