import seedrandom from 'seedrandom';
import type { Card, Rank } from './types';

export const POINT_VALUES: Record<Rank, number> = {
  J: 3,
  '9': 2,
  A: 1,
  '10': 1,
  K: 0,
  Q: 0,
  '8': 0,
  '7': 0,
};

export function cardPoints(card: Card): number {
  return POINT_VALUES[card.rank];
}

export type Rng = () => number;

export function createRng(seed: string): Rng {
  return seedrandom(seed);
}

export function shuffle<T>(items: readonly T[], rng: Rng): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    const a = out[i]!;
    const b = out[j]!;
    out[i] = b;
    out[j] = a;
  }
  return out;
}
