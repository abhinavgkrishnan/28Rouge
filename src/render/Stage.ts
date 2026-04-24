import { Application, Container, Graphics } from 'pixi.js';
import type { Card, GameState, SeatId } from '../engine/types';
import { layoutHand } from './HandLayout';
import { layoutLabels, type LabelPositions } from './SeatLabels';
import { layoutTrick } from './TrickArea';
import { PALETTE, PIXEL_SCALE, STAGE_H, STAGE_W } from './tokens';

export interface RenderStage {
  app: Application;
  root: Container;
  handContainers: Record<SeatId, Container>;
  trickContainer: Container;
  labelsContainer: Container;
}

export interface RenderOptions {
  onPlayerCardClick?: (cardId: string) => void;
  playerCardEnabled?: (card: Card) => boolean;
}

// Base-pixel layout (STAGE_W=480, STAGE_H=320). Cards are 48×64.
// Player fan: center y = 260; cards y=228–292.
// Partner fan: center y = 50; cards y=18–82.
// OppL/R stacks: center y=160, spacing 10, 8-card height 134; cards y=93–227.
// Trick area: center (240, 160); offset ±32 keeps trick cards clear of hand rows.
const SEAT_POSITIONS: Record<SeatId, { x: number; y: number }> = {
  player: { x: STAGE_W / 2, y: STAGE_H - 60 },
  partner: { x: STAGE_W / 2, y: 50 },
  oppL: { x: 44, y: STAGE_H / 2 },
  oppR: { x: STAGE_W - 44, y: STAGE_H / 2 },
};

const LABEL_POSITIONS: LabelPositions = {
  // Player label sits below the hand with enough room for the bid chip
  // (+14 offset) to stay inside the canvas.
  player: { x: STAGE_W / 2, y: STAGE_H - 26 },
  partner: { x: STAGE_W / 2, y: 4 },
  oppL: { x: 44, y: STAGE_H - 28 },
  oppR: { x: STAGE_W - 44, y: STAGE_H - 28 },
};

export async function createStage(parent: HTMLElement): Promise<RenderStage> {
  const app = new Application();
  await app.init({
    width: STAGE_W * PIXEL_SCALE,
    height: STAGE_H * PIXEL_SCALE,
    backgroundColor: PALETTE.bgDark,
    antialias: false,
    // Match backing-store density to the display so high-DPI screens don't
    // double-rasterize through CSS scaling. Combined with autoDensity, Pixi
    // sets canvas.style.{width,height} to the requested CSS size and the
    // bitmap to size×devicePixelRatio.
    resolution: window.devicePixelRatio || 1,
    autoDensity: true,
  });
  parent.appendChild(app.canvas);

  const root = new Container();
  root.scale.set(PIXEL_SCALE);
  app.stage.addChild(root);

  // Felt table background.
  const felt = new Graphics();
  felt.rect(14, 22, STAGE_W - 28, STAGE_H - 44).fill(PALETTE.bgFelt);
  felt.rect(14, 22, STAGE_W - 28, STAGE_H - 44).stroke({ color: PALETTE.cardBlack, width: 1, alignment: 1 });
  root.addChild(felt);

  const handContainers: Record<SeatId, Container> = {
    player: new Container(),
    partner: new Container(),
    oppL: new Container(),
    oppR: new Container(),
  };

  for (const seat of ['player', 'partner', 'oppL', 'oppR'] as const) {
    const c = handContainers[seat];
    c.position.set(SEAT_POSITIONS[seat].x, SEAT_POSITIONS[seat].y);
    root.addChild(c);
  }

  const trickContainer = new Container();
  trickContainer.position.set(STAGE_W / 2, STAGE_H / 2);
  root.addChild(trickContainer);

  const labelsContainer = new Container();
  root.addChild(labelsContainer);

  return { app, root, handContainers, trickContainer, labelsContainer };
}

export function renderState(
  stage: RenderStage,
  state: GameState,
  options: RenderOptions = {},
): void {
  for (const seat of ['player', 'partner', 'oppL', 'oppR'] as const) {
    const opts =
      seat === 'player' && options.onPlayerCardClick !== undefined
        ? {
            onClick: options.onPlayerCardClick,
            ...(options.playerCardEnabled !== undefined && { enabled: options.playerCardEnabled }),
          }
        : {};
    layoutHand(stage.handContainers[seat], state.hands[seat], seat, seat !== 'player', opts);
  }
  layoutTrick(stage.trickContainer, state.currentTrick);
  layoutLabels(stage.labelsContainer, state, LABEL_POSITIONS);
}
