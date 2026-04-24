import type { GameState } from '../engine/types';
import { createScreenRoot, type ScreenHandle } from './common';

export interface RoundEndScreenProps {
  onNewHand(): void;
}

const TEAM_LABEL = { us: 'US', them: 'THEM' } as const;

export function createRoundEndScreen(props: RoundEndScreenProps): ScreenHandle {
  const root = createScreenRoot('round-end');
  root.innerHTML = `
    <header class="screen__header">
      <h1>ROUND OVER</h1>
    </header>
    <div class="verdict"></div>
    <dl class="round-stats">
      <dt>bid</dt><dd data-field="bid">—</dd>
      <dt>bidder team</dt><dd data-field="team">—</dd>
      <dt>points captured</dt><dd data-field="points">—</dd>
    </dl>
    <div class="scores">
      <div class="score"><span class="score__label">US</span><span class="score__value" data-field="us">0</span></div>
      <div class="score"><span class="score__label">THEM</span><span class="score__value" data-field="them">0</span></div>
    </div>
    <div class="round-end-actions">
      <button type="button" class="bid-btn" data-action="new-hand">NEW HAND</button>
    </div>
  `;

  const verdict = root.querySelector<HTMLDivElement>('.verdict')!;
  const fieldBid = root.querySelector<HTMLElement>('[data-field="bid"]')!;
  const fieldTeam = root.querySelector<HTMLElement>('[data-field="team"]')!;
  const fieldPoints = root.querySelector<HTMLElement>('[data-field="points"]')!;
  const fieldUs = root.querySelector<HTMLElement>('[data-field="us"]')!;
  const fieldThem = root.querySelector<HTMLElement>('[data-field="them"]')!;
  const newHandBtn = root.querySelector<HTMLButtonElement>('[data-action="new-hand"]')!;

  newHandBtn.addEventListener('click', () => props.onNewHand());

  function update(state: GameState): void {
    fieldUs.textContent = String(state.scores.us);
    fieldThem.textContent = String(state.scores.them);
    const r = state.roundResult;
    if (r === null) {
      verdict.textContent = '';
      fieldBid.textContent = '—';
      fieldTeam.textContent = '—';
      fieldPoints.textContent = '—';
      return;
    }
    fieldBid.textContent = String(r.bid);
    fieldTeam.textContent = TEAM_LABEL[r.bidderTeam];
    fieldPoints.textContent = `${r.pointsCaptured} / ${r.bid}`;
    verdict.textContent = r.hit ? `${TEAM_LABEL[r.bidderTeam]} made their bid.` : `${TEAM_LABEL[r.bidderTeam]} fell short.`;
    verdict.classList.toggle('verdict--hit', r.hit);
    verdict.classList.toggle('verdict--miss', !r.hit);
  }

  return {
    element: root,
    update,
    destroy() {
      root.remove();
    },
  };
}
