import { cardPoints } from '../engine';
import type { Card, GameState, SeatId, Suit, Trick } from '../engine/types';
import { TEAM_OF } from '../engine/types';
import type { ScreenHandle } from './common';

const SEAT_LABEL: Record<SeatId, string> = {
  player: 'YOU',
  partner: 'PARTNER',
  oppL: 'OPP L',
  oppR: 'OPP R',
};

const SUIT_GLYPH: Record<Suit, string> = {
  spades: '♠',
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
};

const STORAGE_KEY = 'twentyEight:devMode';
const AUTOSAVE_KEY = 'twentyEight:devAutoSave';

function timestamp(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    d.getFullYear() +
    pad(d.getMonth() + 1) +
    pad(d.getDate()) +
    '-' +
    pad(d.getHours()) +
    pad(d.getMinutes()) +
    pad(d.getSeconds())
  );
}

// Browsers can't write to an app-chosen directory without the File System
// Access API and a user prompt, so each "save" triggers a normal download.
// The user's browser Downloads folder becomes the de-facto log directory.
function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function formatCard(card: Card): string {
  return `${card.rank}${SUIT_GLYPH[card.suit]}`;
}

function formatPlay(p: { seat: SeatId; card: Card }): string {
  return `${SEAT_LABEL[p.seat]} ${formatCard(p.card)}`;
}

function handToString(cards: readonly Card[]): string {
  return cards.map(formatCard).join(' ');
}

// Snapshot of a completed round — we keep a history so the user can scroll
// back through prior rounds instead of having to copy before hitting NEW HAND.
interface RoundSnapshot {
  seed: string;
  bid: { amount: number; bidder: SeatId; team: 'us' | 'them' } | null;
  trumpSuit: Suit | null;
  initialHands: Record<SeatId, Card[]>;
  tricks: Trick[];
  finalScores: { us: number; them: number };
  hit: boolean;
}

function snapshotOf(state: GameState): RoundSnapshot {
  const bidder = state.bid.winningBidder;
  const amount = state.bid.winningBid;
  return {
    seed: state.seed,
    bid:
      bidder !== null && amount !== null
        ? { amount, bidder, team: TEAM_OF[bidder] }
        : null,
    trumpSuit: state.trump.suit,
    initialHands: {
      player: [...state.initialHands.player],
      partner: [...state.initialHands.partner],
      oppL: [...state.initialHands.oppL],
      oppR: [...state.initialHands.oppR],
    },
    tricks: state.tricks.map((t) => ({ ...t, plays: [...t.plays] })),
    finalScores: { ...state.scores },
    hit: state.roundResult?.hit ?? false,
  };
}

export function createDevPanel(): ScreenHandle {
  const root = document.createElement('section');
  root.className = 'dev-panel';
  root.innerHTML = `
    <header class="dev-panel__header">
      <label class="dev-toggle">
        <input type="checkbox" />
        <span class="dev-toggle__label">DEV</span>
      </label>
      <div class="dev-panel__summary" data-field="summary"></div>
      <div class="dev-panel__actions">
        <button type="button" class="dev-btn" data-action="copy">COPY JSON</button>
        <button type="button" class="dev-btn" data-action="download">DOWNLOAD</button>
        <label class="dev-auto">
          <input type="checkbox" data-action="autosave" />
          <span>auto-save each round</span>
        </label>
        <button type="button" class="dev-btn" data-action="clear">CLEAR HISTORY</button>
      </div>
    </header>
    <div class="dev-panel__body" hidden>
      <section class="dev-panel__section">
        <h2>current round</h2>
        <div data-field="initialHands"></div>
        <table class="dev-panel__tricks">
          <thead>
            <tr><th>#</th><th>leader</th><th>plays (in order)</th><th>winner</th><th>pts</th></tr>
          </thead>
          <tbody data-field="tricks"></tbody>
        </table>
      </section>
      <section class="dev-panel__section" data-field="historySection" hidden>
        <h2 data-field="historyTitle">round history</h2>
        <ol class="dev-panel__history" data-field="history"></ol>
      </section>
      <details class="dev-panel__json-wrap">
        <summary>raw state</summary>
        <pre class="dev-panel__json" data-field="json"></pre>
      </details>
    </div>
  `;

  const checkbox = root.querySelector<HTMLInputElement>('.dev-toggle input')!;
  const body = root.querySelector<HTMLDivElement>('.dev-panel__body')!;
  const summary = root.querySelector<HTMLDivElement>('[data-field="summary"]')!;
  const initialHandsEl = root.querySelector<HTMLDivElement>('[data-field="initialHands"]')!;
  const tricksBody = root.querySelector<HTMLTableSectionElement>('[data-field="tricks"]')!;
  const historySection = root.querySelector<HTMLElement>('[data-field="historySection"]')!;
  const historyTitle = root.querySelector<HTMLHeadingElement>('[data-field="historyTitle"]')!;
  const historyEl = root.querySelector<HTMLOListElement>('[data-field="history"]')!;
  const jsonPre = root.querySelector<HTMLPreElement>('[data-field="json"]')!;
  const copyBtn = root.querySelector<HTMLButtonElement>('[data-action="copy"]')!;
  const downloadBtn = root.querySelector<HTMLButtonElement>('[data-action="download"]')!;
  const autosaveBox = root.querySelector<HTMLInputElement>('[data-action="autosave"]')!;
  const clearBtn = root.querySelector<HTMLButtonElement>('[data-action="clear"]')!;

  const persisted = localStorage.getItem(STORAGE_KEY) === 'true';
  checkbox.checked = persisted;
  body.hidden = !persisted;
  autosaveBox.checked = localStorage.getItem(AUTOSAVE_KEY) === 'true';

  checkbox.addEventListener('change', () => {
    body.hidden = !checkbox.checked;
    localStorage.setItem(STORAGE_KEY, String(checkbox.checked));
  });
  autosaveBox.addEventListener('change', () => {
    localStorage.setItem(AUTOSAVE_KEY, String(autosaveBox.checked));
  });

  let lastState: GameState | null = null;
  const history: RoundSnapshot[] = [];
  let lastPhaseWasRoundEnd = false;

  function buildPayload(): { current: GameState; history: RoundSnapshot[] } | null {
    if (lastState === null) return null;
    return { current: lastState, history };
  }

  copyBtn.addEventListener('click', () => {
    const payload = buildPayload();
    if (payload === null) return;
    const text = JSON.stringify(payload, null, 2);
    void navigator.clipboard?.writeText(text).catch(() => {
      // eslint-disable-next-line no-console
      console.log(text);
    });
    copyBtn.textContent = 'COPIED';
    setTimeout(() => (copyBtn.textContent = 'COPY JSON'), 1200);
  });

  downloadBtn.addEventListener('click', () => {
    const payload = buildPayload();
    if (payload === null) return;
    const seed = lastState?.seed ?? 'unknown';
    downloadJson(`28rouge-${seed}-${timestamp()}.json`, payload);
  });

  clearBtn.addEventListener('click', () => {
    history.length = 0;
    renderHistory();
  });

  function renderSummary(state: GameState): void {
    const bidder = state.bid.winningBidder;
    const trump = state.trump.suit;
    const parts = [
      `seed ${state.seed}`,
      `phase ${state.phase}`,
      bidder !== null && state.bid.winningBid !== null
        ? `bid ${state.bid.winningBid} by ${SEAT_LABEL[bidder]} (${TEAM_OF[bidder]})`
        : 'bid —',
      trump !== null
        ? `trump ${SUIT_GLYPH[trump]} ${state.trump.revealed ? 'revealed' : 'hidden'}`
        : 'trump —',
      `US ${state.scores.us} · THEM ${state.scores.them}`,
    ];
    summary.textContent = parts.join(' · ');
  }

  function renderInitialHands(state: GameState): void {
    const rows = (['player', 'partner', 'oppL', 'oppR'] as const).map((seat) => {
      const cards = state.initialHands[seat];
      const shown = cards.length > 0 ? handToString(cards) : '—';
      return `<div class="dev-hand"><span class="dev-hand__seat">${SEAT_LABEL[seat]}</span>${shown}</div>`;
    });
    initialHandsEl.innerHTML = rows.join('');
  }

  function trickRow(n: number, t: Trick, inProgress: boolean): string {
    const pointsLive = inProgress
      ? t.plays.reduce((s, p) => s + cardPoints(p.card), 0)
      : t.pointsCaptured;
    const winnerCell = t.winner
      ? `${SEAT_LABEL[t.winner]} (${TEAM_OF[t.winner]})`
      : inProgress
      ? '<em>in progress</em>'
      : '—';
    return `
      <tr class="${inProgress ? 'dev-panel__current' : ''}">
        <td>${n}${inProgress ? '*' : ''}</td>
        <td>${SEAT_LABEL[t.leader]}</td>
        <td>${t.plays.map(formatPlay).join(' · ')}</td>
        <td>${winnerCell}</td>
        <td>${pointsLive}</td>
      </tr>
    `;
  }

  function renderTricks(state: GameState): void {
    const rows = state.tricks.map((t, i) => trickRow(i + 1, t, false));
    if (state.currentTrick !== null) {
      rows.push(trickRow(state.tricks.length + 1, state.currentTrick, true));
    }
    tricksBody.innerHTML = rows.join('');
  }

  function renderHistory(): void {
    if (history.length === 0) {
      historySection.hidden = true;
      return;
    }
    historySection.hidden = false;
    historyTitle.textContent = `round history (${history.length})`;
    historyEl.innerHTML = history
      .map((r, i) => {
        const bid =
          r.bid !== null
            ? `${r.bid.amount} by ${SEAT_LABEL[r.bid.bidder]} (${r.bid.team})`
            : '—';
        const trump = r.trumpSuit !== null ? SUIT_GLYPH[r.trumpSuit] : '—';
        const result = r.hit ? 'hit' : 'miss';
        return `<li>
          <span class="dev-hist__idx">#${i + 1}</span>
          <span>seed ${r.seed}</span>
          <span>bid ${bid}</span>
          <span>trump ${trump}</span>
          <span>${r.finalScores.us}–${r.finalScores.them}</span>
          <span class="dev-hist__${result}">${result}</span>
        </li>`;
      })
      .join('');
  }

  function update(state: GameState): void {
    lastState = state;

    // Capture a snapshot on the first tick after entering roundEnd.
    const isRoundEnd = state.phase === 'roundEnd';
    if (isRoundEnd && !lastPhaseWasRoundEnd) {
      history.push(snapshotOf(state));
      // Auto-save the full payload (current + all rounds so far) when enabled.
      // Lands in the browser's Downloads folder as a timestamped JSON file.
      if (autosaveBox.checked) {
        downloadJson(
          `28rouge-${state.seed}-round${history.length}-${timestamp()}.json`,
          { current: state, history },
        );
      }
    }
    lastPhaseWasRoundEnd = isRoundEnd;

    renderSummary(state);
    renderInitialHands(state);
    renderTricks(state);
    renderHistory();
    jsonPre.textContent = JSON.stringify(state, null, 2);
  }

  return {
    element: root,
    update,
    destroy() {
      root.remove();
    },
  };
}
