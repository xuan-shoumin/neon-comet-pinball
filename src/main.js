// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s
// steps (several in a slow frame, none in a fast one), and the renderer paints what is
// there. The game moves between four screens: title, play, paused and game over.
//
// ?seed=N fixes the random pattern. ?shot=start|play|end (with &seed=N) stages that scene
// instead of running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import {
  EVENT_BONUS,
  EVENT_BUMPER,
  EVENT_DRAIN,
  EVENT_LANE,
  EVENT_LAUNCH,
  EVENT_MULTIBALL,
  EVENT_OVER,
  EVENT_RAMP,
  EVENT_SAVE,
  EVENT_SLING,
  EVENT_TARGET,
  createWorld,
} from './world.js';
import { ACTION_CONFIRM, ACTION_LAUNCH, ACTION_PAUSE, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { createSound } from './sound.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);
const sound = createSound();

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    announce('Playing. Three balls. Tap or hold Space to launch. Light C-O-M for multiball.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    announce(`Game over. Score ${world.state.score}. Best ${best}.`);
  }

  function handleActions(actions) {
    // Space (the plunger release) also starts the game from the title or game-over screen.
    const start = actions & (ACTION_CONFIRM | ACTION_LAUNCH);
    if (start && (screen === SCREEN_TITLE || screen === SCREEN_OVER)) {
      startGame();
      // The press that started the game must not also fire the first ball: the
      // ball waits in the lane until the player launches it on purpose.
      return actions & ~(ACTION_CONFIRM | ACTION_LAUNCH);
    }
    if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    } else if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    }
    return actions;
  }

  function playEvents(events) {
    if (events & EVENT_BUMPER) sound.bumper();
    if (events & EVENT_SLING) sound.sling();
    if (events & EVENT_LANE) sound.lane();
    if (events & EVENT_RAMP) sound.ramp();
    if (events & EVENT_TARGET) sound.target();
    if (events & EVENT_DRAIN) sound.drain();
    if (events & EVENT_LAUNCH) sound.launch();
    if (events & EVENT_MULTIBALL) {
      sound.multiball();
      announce('Multiball!');
    }
    if (events & EVENT_BONUS) announce(world.state.message);
    if (events & EVENT_SAVE) announce('Ball saved!');
  }

  function step(actions) {
    if (screen === SCREEN_TITLE) {
      // The title screen's backdrop: a ball bounces around the table on its own.
      const laneBall = world.state.balls.find((ball) => ball.inLane);
      const controls = laneBall
        ? world.state.plungerCharge >= 0.9
          ? { left: false, right: false, plunger: false, launch: true }
          : { left: false, right: false, plunger: true, launch: false }
        : { left: false, right: false, plunger: false, launch: false };
      world.step(STEP, controls, true);
      return;
    }
    const held = input.held();
    const events = world.step(
      STEP,
      // A tap (ACTION_CONFIRM) also launches: on touch screens there is no Space key,
      // so without this the plunger has no control at all and a served ball can never
      // be launched. It only fires while a ball is resting in the lane.
      { left: held.left, right: held.right, plunger: held.plunger, launch: Boolean(actions & (ACTION_LAUNCH | ACTION_CONFIRM)) },
      false,
    );
    playEvents(events);
    if (events & EVENT_OVER) endGame();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    // One read of the one-shot presses per frame: handleActions and step share them,
    // so a plunger release is never eaten before the world sees it. handleActions
    // returns what step should see: the press that started a new game is stripped,
    // so it cannot also fire the first ball.
    const actions = input.takeActions();
    const stepActions = handleActions(actions);
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step(stepActions);
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best);
  }

  // Leaving the tab pauses a running game rather than letting the ball drain unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      announce('Paused.');
    }
  });

  announce('Neon Comet Pinball. Press Space or tap to start — tap again to launch.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
