import { createStore } from 'zustand/vanilla';
import { initial, reduce } from '../engine';
import type { Action, GameState } from '../engine/types';

export interface GameStore {
  state: GameState;
  dispatch(action: Action): void;
  reset(seed: string): void;
}

export const gameStore = createStore<GameStore>((set, get) => ({
  state: initial('init'),
  dispatch(action) {
    set({ state: reduce(get().state, action) });
  },
  reset(seed) {
    set({ state: initial(seed) });
  },
}));
