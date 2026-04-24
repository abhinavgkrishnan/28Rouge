import { legalBidsFor } from '../engine';
import type { GameState, SeatId } from '../engine/types';
import { createScreenRoot, renderHtmlCard, type ScreenHandle } from './common';

export interface BidScreenProps {
  onPlaceBid(bid: number): void;
  onPass(): void;
}

const SEAT_ORDER: readonly SeatId[] = ['player', 'partner', 'oppL', 'oppR'];
const SEAT_LABEL: Record<SeatId, string> = {
  player: 'YOU',
  partner: 'PARTNER',
  oppL: 'OPP L',
  oppR: 'OPP R',
};

export function createBidScreen(props: BidScreenProps): ScreenHandle {
  const root = createScreenRoot('bid');
  root.innerHTML = `
    <header class="screen__header">
      <h1>BIDDING</h1>
      <p class="screen__subtitle">min 14 · max 28 · +1 vs opp, tier-jump vs partner</p>
    </header>
    <div class="bid-history" role="list"></div>
    <div class="bid-hand" aria-label="your hand"></div>
    <div class="bid-status"></div>
    <div class="bid-actions" role="group" aria-label="your bid"></div>
  `;

  const history = root.querySelector<HTMLDivElement>('.bid-history')!;
  const handEl = root.querySelector<HTMLDivElement>('.bid-hand')!;
  const status = root.querySelector<HTMLDivElement>('.bid-status')!;
  const actions = root.querySelector<HTMLDivElement>('.bid-actions')!;

  function chipValueFor(state: GameState, seat: SeatId): string {
    if (state.bid.passes.includes(seat)) return 'pass';
    if (state.bid.currentBidder === seat && state.bid.currentBid !== null) {
      return String(state.bid.currentBid);
    }
    return state.turn === seat ? '...' : '—';
  }

  function update(state: GameState): void {
    history.replaceChildren();
    for (const seat of SEAT_ORDER) {
      const chip = document.createElement('div');
      chip.className = 'chip';
      chip.setAttribute('role', 'listitem');
      if (state.turn === seat && state.phase === 'bidding') chip.classList.add('is-turn');
      if (state.bid.passes.includes(seat)) chip.classList.add('is-pass');
      if (state.bid.currentBidder === seat) chip.classList.add('is-top');

      const label = document.createElement('span');
      label.className = 'chip__label';
      label.textContent = SEAT_LABEL[seat];

      const value = document.createElement('span');
      value.className = 'chip__value';
      value.textContent = chipValueFor(state, seat);

      chip.append(label, value);
      history.append(chip);
    }

    handEl.replaceChildren();
    for (const card of state.hands.player) {
      handEl.append(renderHtmlCard(card, { disabled: true }));
    }

    actions.replaceChildren();
    const isPlayerTurn = state.phase === 'bidding' && state.turn === 'player';
    if (!isPlayerTurn) {
      status.textContent =
        state.phase !== 'bidding'
          ? 'bidding complete.'
          : `waiting for ${SEAT_LABEL[state.turn!]}…`;
      return;
    }

    status.textContent =
      state.bid.currentBid === null
        ? 'opening bid — minimum 14.'
        : `current bid: ${state.bid.currentBid} by ${SEAT_LABEL[state.bid.currentBidder!]}.`;

    for (const bid of legalBidsFor(state, 'player')) {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'bid-btn';
      btn.textContent = `BID ${bid}`;
      btn.addEventListener('click', () => props.onPlaceBid(bid));
      actions.append(btn);
    }
    const pass = document.createElement('button');
    pass.type = 'button';
    pass.className = 'bid-btn bid-btn--pass';
    pass.textContent = 'PASS';
    pass.addEventListener('click', () => props.onPass());
    actions.append(pass);
  }

  return {
    element: root,
    update,
    destroy() {
      root.remove();
    },
  };
}
