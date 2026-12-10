// The screenshot scenes behind ?shot=start|play|end. Each one plays the real rules
// forward from a fresh world, steered by a simple autopilot, so the frame is what a real
// game looks like and the same seed always gives the same frame.
//   start: the title screen over a live table, a ball bouncing around behind it.
//   play: a launched ball kept alive by the autopilot's flipper pulses.
//   end: no flips at all, so the balls drain and the game ends.

import { STEP } from './config.js';
import { EVENT_OVER } from './world.js';
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

const START_SECONDS = 6;
const PLAY_SECONDS = 24;
const END_LIMIT_SECONDS = 300;

/** Flip a flipper for a short pulse when a falling ball is just above it. */
function autopilotControls(world, holdUntil) {
  const controls = { left: false, right: false, plunger: false, launch: false };
  const state = world.state;

  const laneBall = state.balls.find((ball) => ball.inLane);
  if (laneBall) {
    if (state.plungerCharge >= 0.95) controls.launch = true;
    else controls.plunger = true;
    return controls;
  }

  for (const ball of state.balls) {
    if (ball.onRamp >= 0 || ball.inLane) continue;
    if (ball.vy <= 0 || ball.y < 1050 || ball.y > 1175) continue;
    if (ball.x >= 280 && ball.x <= 460) holdUntil.left = state.elapsed + 0.09;
    if (ball.x >= 440 && ball.x <= 620) holdUntil.right = state.elapsed + 0.09;
  }
  controls.left = state.elapsed < holdUntil.left;
  controls.right = state.elapsed < holdUntil.right;
  return controls;
}

/**
 * Set `world` to the named scene (start, play or end; any other name is start) and return
 * the screen to draw over it and the best score to show.
 */
export function stageShot(name, world) {
  world.reset();
  const holdUntil = { left: 0, right: 0 };

  if (name !== 'play' && name !== 'end') {
    // Title: launch a ball and let it bounce around behind the title card.
    for (let index = 0; index < START_SECONDS / STEP; index += 1) {
      const controls = autopilotControls(world, holdUntil);
      world.step(STEP, controls, true);
    }
    return { screen: SCREEN_TITLE, best: 0 };
  }

  if (name === 'end') {
    // No flips: the balls drain and the game ends on its own.
    for (let index = 0; index < END_LIMIT_SECONDS / STEP; index += 1) {
      const state = world.state;
      const laneBall = state.balls.find((ball) => ball.inLane);
      const controls = laneBall
        ? state.plungerCharge >= 0.95
          ? { left: false, right: false, plunger: false, launch: true }
          : { left: false, right: false, plunger: true, launch: false }
        : { left: false, right: false, plunger: false, launch: false };
      if (world.step(STEP, controls, false) & EVENT_OVER) break;
    }
    return { screen: SCREEN_OVER, best: world.state.score };
  }

  // Play: keep the ball alive with the autopilot until the scene has scored.
  for (let index = 0; index < PLAY_SECONDS / STEP; index += 1) {
    world.step(STEP, autopilotControls(world, holdUntil), false);
    if (world.state.score >= 600) break;
  }
  const over = world.state.balls.length === 0 && world.state.reserve === 0;
  return { screen: over ? SCREEN_OVER : SCREEN_PLAY, best: world.state.score };
}
