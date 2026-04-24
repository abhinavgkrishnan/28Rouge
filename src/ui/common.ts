import type { Card, GameState, Suit } from '../engine/types';

export interface ScreenHandle {
  readonly element: HTMLElement;
  update(state: GameState): void;
  destroy(): void;
}

const SUIT_GLYPH: Record<Suit, string> = {
  spades: '♠',
  hearts: '♥',
  diamonds: '♦',
  clubs: '♣',
};

export interface CardButtonOptions {
  onClick?: () => void;
  disabled?: boolean;
  selected?: boolean;
}

export function renderHtmlCard(card: Card, opts: CardButtonOptions = {}): HTMLButtonElement {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = 'card';
  if (opts.selected) btn.classList.add('is-selected');
  btn.disabled = opts.disabled === true;
  btn.dataset['cardId'] = card.id;
  const red = card.suit === 'hearts' || card.suit === 'diamonds';
  btn.dataset['suitColor'] = red ? 'red' : 'black';

  const rank = document.createElement('span');
  rank.className = 'card__rank';
  rank.textContent = card.rank;

  const suit = document.createElement('span');
  suit.className = 'card__suit';
  suit.textContent = SUIT_GLYPH[card.suit];

  const big = document.createElement('span');
  big.className = 'card__big';
  big.textContent = SUIT_GLYPH[card.suit];

  btn.append(rank, suit, big);
  if (opts.onClick) btn.addEventListener('click', opts.onClick);
  return btn;
}

export function createScreenRoot(variant: string): HTMLElement {
  const el = document.createElement('section');
  el.className = `screen screen--${variant}`;
  return el;
}
