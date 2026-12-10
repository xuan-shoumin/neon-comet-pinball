// Neon Comet Pinball: the rules and the physics, with no drawing and no browser in it.
// A ball, two flippers, three pop bumpers, two slingshots, three rollover lanes, a comet
// star, three drop targets, a raised ramp and a plunger. step() advances one fixed step
// and returns what happened as bit flags, so the caller can react (sounds, announcements)
// without the world knowing about screens or sound. Nothing here allocates after
// createWorld returns, and the only randomness is the seeded generator, so a fixed seed
// and fixed inputs always replay the same game.

import {
  BALL,
  BALLS_PER_GAME,
  BALL_SAVE_SECONDS,
  BUMPERS,
  DRAIN_Y,
  FIELD,
  FLIPPERS,
  GRAVITY,
  LANES,
  LANES_BONUS,
  PLUNGER,
  RAMP,
  SLINGS,
  STAR,
  SUBSTEPS,
  TARGETS,
  TARGETS_BONUS,
  WALLS,
  WALL_BOUNCE,
} from './config.js';

export const EVENT_BUMPER = 1;
export const EVENT_SLING = 2;
export const EVENT_LANE = 4;
export const EVENT_RAMP = 8;
export const EVENT_TARGET = 16;
export const EVENT_DRAIN = 32;
export const EVENT_OVER = 64;
export const EVENT_LAUNCH = 128;
export const EVENT_MULTIBALL = 256;
export const EVENT_SAVE = 512;
export const EVENT_BONUS = 1024;

const TAU = Math.PI * 2;

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function length(x, y) {
  return Math.hypot(x, y);
}

/** Closest point on the segment (x1,y1)-(x2,y2) to (px,py). */
function closestOnSegment(px, py, segment) {
  const dx = segment.x2 - segment.x1;
  const dy = segment.y2 - segment.y1;
  const lenSq = dx * dx + dy * dy;
  let t = lenSq === 0 ? 0 : ((px - segment.x1) * dx + (py - segment.y1) * dy) / lenSq;
  t = clamp(t, 0, 1);
  return { x: segment.x1 + t * dx, y: segment.y1 + t * dy, t };
}

/** A Catmull-Rom spline through the ramp's control points, sampled into a polyline. */
function sampleRampPath(points, samples) {
  const pts = [{ ...points[0] }, ...points, { ...points[points.length - 1] }];
  const out = [];
  for (let i = 0; i < pts.length - 3; i += 1) {
    const p0 = pts[i];
    const p1 = pts[i + 1];
    const p2 = pts[i + 2];
    const p3 = pts[i + 3];
    for (let j = 0; j < samples; j += 1) {
      const t = j / samples;
      const t2 = t * t;
      const t3 = t2 * t;
      out.push({
        x:
          0.5 *
          (2 * p1.x +
            (-p0.x + p2.x) * t +
            (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 +
            (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        y:
          0.5 *
          (2 * p1.y +
            (-p0.y + p2.y) * t +
            (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 +
            (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3),
      });
    }
  }
  out.push({ ...points[points.length - 1] });
  return out;
}

function pathLengths(polyline) {
  const lengths = [0];
  for (let i = 1; i < polyline.length; i += 1) {
    lengths.push(lengths[i - 1] + length(polyline[i].x - polyline[i - 1].x, polyline[i].y - polyline[i - 1].y));
  }
  return lengths;
}

export function createWorld(random) {
  const rampPolyline = sampleRampPath(RAMP.path, 24);
  const rampLengths = pathLengths(rampPolyline);
  const rampTotal = rampLengths[rampLengths.length - 1];

  /** Position and tangent on the ramp at distance `d` along it. */
  function rampAt(d) {
    const clamped = clamp(d, 0, rampTotal);
    let i = 1;
    while (i < rampLengths.length - 1 && rampLengths[i] < clamped) i += 1;
    const segLen = rampLengths[i] - rampLengths[i - 1] || 1;
    const t = (clamped - rampLengths[i - 1]) / segLen;
    const a = rampPolyline[i - 1];
    const b = rampPolyline[i];
    const x = a.x + (b.x - a.x) * t;
    const y = a.y + (b.y - a.y) * t;
    const tx = (b.x - a.x) / segLen;
    const ty = (b.y - a.y) / segLen;
    return { x, y, tx, ty };
  }

  const leftRest = (FLIPPERS.restDeg * Math.PI) / 180;
  const leftUp = (FLIPPERS.upDeg * Math.PI) / 180;
  const rightRest = Math.PI - leftRest;
  const rightUp = Math.PI - leftUp;

  const flippers = {
    left: { angle: leftRest, omega: 0 },
    right: { angle: rightRest, omega: 0 },
  };

  const balls = [];
  const bumperFlash = [0, 0, 0];
  const lanesLit = [false, false, false];
  const targetsDown = [false, false, false];

  const state = {
    balls,
    flippers,
    bumperFlash,
    lanesLit,
    targetsDown,
    score: 0,
    reserve: BALLS_PER_GAME,
    starHits: 0,
    saveTimer: 0,
    // One ball save per ball served: once it is used, the next launch gets no fresh window.
    saveAvailable: true,
    plungerCharge: 0,
    message: '',
    messageUntil: 0,
    elapsed: 0,
    rampPolyline,
  };

  function showMessage(text, seconds) {
    state.message = text;
    state.messageUntil = state.elapsed + seconds;
  }

  function newBall() {
    return {
      x: PLUNGER.x,
      y: PLUNGER.restY,
      vx: 0,
      vy: 0,
      r: BALL.radius,
      inLane: true,
      onRamp: -1,
      idleTime: 0,
      lanesInside: [false, false, false],
      starInside: false,
    };
  }

  function serveBall() {
    if (state.reserve <= 0) return false;
    state.reserve -= 1;
    balls.push(newBall());
    state.saveAvailable = true;
    return true;
  }

  function reset() {
    balls.length = 0;
    for (let i = 0; i < bumperFlash.length; i += 1) bumperFlash[i] = 0;
    for (let i = 0; i < lanesLit.length; i += 1) lanesLit[i] = false;
    for (let i = 0; i < targetsDown.length; i += 1) targetsDown[i] = false;
    state.score = 0;
    state.reserve = BALLS_PER_GAME;
    state.starHits = 0;
    state.saveTimer = 0;
    state.plungerCharge = 0;
    state.message = '';
    state.messageUntil = 0;
    state.elapsed = 0;
    flippers.left.angle = leftRest;
    flippers.left.omega = 0;
    flippers.right.angle = rightRest;
    flippers.right.omega = 0;
    serveBall();
  }

  /** Push the ball out of a wall segment and bounce it off. */
  function collideWall(ball, wall) {
    const closest = closestOnSegment(ball.x, ball.y, wall);
    const dx = ball.x - closest.x;
    const dy = ball.y - closest.y;
    const dist = length(dx, dy);
    if (dist >= ball.r) return;
    // Dead centre on the segment (distance zero) has no normal of its own:
    // push the ball up, out of the table's floor, rather than letting it fall through.
    const nx = dist === 0 ? 0 : dx / dist;
    const ny = dist === 0 ? -1 : dy / dist;
    ball.x = closest.x + nx * ball.r;
    ball.y = closest.y + ny * ball.r;
    const vn = ball.vx * nx + ball.vy * ny;
    if (vn < 0) {
      ball.vx -= (1 + WALL_BOUNCE) * vn * nx;
      ball.vy -= (1 + WALL_BOUNCE) * vn * ny;
    }
  }

  /** A flipper is a moving segment: the ball bounces off it and picks up its swing. */
  function flipperSegment(side) {
    const flipper = flippers[side];
    const pivot = FLIPPERS[side];
    const tipX = pivot.x + FLIPPERS.length * Math.cos(flipper.angle);
    const tipY = pivot.y + FLIPPERS.length * Math.sin(flipper.angle);
    return { x1: pivot.x, y1: pivot.y, x2: tipX, y2: tipY };
  }

  function collideFlipper(ball, side) {
    const flipper = flippers[side];
    const pivot = FLIPPERS[side];
    const segment = flipperSegment(side);
    const closest = closestOnSegment(ball.x, ball.y, segment);
    const dx = ball.x - closest.x;
    const dy = ball.y - closest.y;
    const dist = length(dx, dy);
    // The flipper is a capsule 8 px thick, so a fast ball cannot slip through it.
    const touch = ball.r + 8;
    if (dist >= touch) return;
    const nx = dist === 0 ? 0 : dx / dist;
    const ny = dist === 0 ? -1 : dy / dist;
    ball.x = closest.x + nx * touch;
    ball.y = closest.y + ny * touch;
    // Velocity of the flipper's surface at the contact point.
    const rx = closest.x - pivot.x;
    const ry = closest.y - pivot.y;
    const cvx = -flipper.omega * ry;
    const cvy = flipper.omega * rx;
    const rvx = ball.vx - cvx;
    const rvy = ball.vy - cvy;
    const vn = rvx * nx + rvy * ny;
    if (vn < 0) {
      ball.vx -= 1.55 * vn * nx;
      ball.vy -= 1.55 * vn * ny;
    }
  }

  function collideCircle(ball, cx, cy, radius, kick, jitter) {
    const dx = ball.x - cx;
    const dy = ball.y - cy;
    const dist = length(dx, dy);
    const minDist = ball.r + radius;
    if (dist >= minDist) return false;
    const nx = dist === 0 ? 0 : dx / dist;
    const ny = dist === 0 ? -1 : dy / dist;
    ball.x = cx + nx * minDist;
    ball.y = cy + ny * minDist;
    const speed = Math.max(kick, length(ball.vx, ball.vy) * 1.05);
    const angle = Math.atan2(ny, nx) + (random() - 0.5) * jitter;
    ball.vx = Math.cos(angle) * speed;
    ball.vy = Math.sin(angle) * speed;
    return true;
  }

  function collideTarget(ball, target, index) {
    if (targetsDown[index]) return false;
    const cx = clamp(ball.x, target.x, target.x + target.w);
    const cy = clamp(ball.y, target.y, target.y + target.h);
    const dx = ball.x - cx;
    const dy = ball.y - cy;
    const dist = length(dx, dy);
    if (dist >= ball.r) return false;
    let nx;
    let ny;
    if (dist === 0) {
      nx = 0;
      ny = -1;
    } else {
      nx = dx / dist;
      ny = dy / dist;
    }
    ball.x = cx + nx * ball.r;
    ball.y = cy + ny * ball.r;
    const vn = ball.vx * nx + ball.vy * ny;
    if (vn < 0) {
      ball.vx -= 1.4 * vn * nx;
      ball.vy -= 1.4 * vn * ny;
    }
    targetsDown[index] = true;
    return true;
  }

  function insideSensor(ball, sensor) {
    return length(ball.x - sensor.x, ball.y - sensor.y) < sensor.r + ball.r * 0.4;
  }

  function stepFlipper(flipper, targetAngle, dt, held) {
    const speed = held ? FLIPPERS.upSpeed : FLIPPERS.downSpeed;
    const before = flipper.angle;
    if (flipper.angle < targetAngle) flipper.angle = Math.min(targetAngle, flipper.angle + speed * dt);
    else if (flipper.angle > targetAngle) flipper.angle = Math.max(targetAngle, flipper.angle - speed * dt);
    flipper.omega = (flipper.angle - before) / dt;
  }

  function launchLaneBall(ball, power) {
    ball.inLane = false;
    ball.vx = 0;
    ball.vy = -(PLUNGER.minPower + (PLUNGER.maxPower - PLUNGER.minPower) * power);
    if (state.saveAvailable) state.saveTimer = BALL_SAVE_SECONDS;
    state.plungerCharge = 0;
  }

  /**
   * One fixed step. `controls` is { left, right, plunger } held states plus a one-shot
   * `launch` flag for the plunger release. With `harmless` set (the title screen's
   * backdrop) the ball bounces around, nothing scores and nothing drains.
   */
  function step(dt, controls, harmless) {
    let events = 0;
    const sub = dt / SUBSTEPS;
    state.elapsed += dt;
    if (state.saveTimer > 0) state.saveTimer = Math.max(0, state.saveTimer - dt);
    for (let i = 0; i < bumperFlash.length; i += 1) {
      if (bumperFlash[i] > 0) bumperFlash[i] = Math.max(0, bumperFlash[i] - dt);
    }
    if (state.message !== '' && state.elapsed > state.messageUntil) state.message = '';

    for (let s = 0; s < SUBSTEPS; s += 1) {
      stepFlipper(flippers.left, controls.left ? leftUp : leftRest, sub, controls.left);
      stepFlipper(flippers.right, controls.right ? rightUp : rightRest, sub, controls.right);

      // The plunger charges while held; releasing it fires the ball in the lane.
      // It only fires once the ball is resting on the lane floor, so a ball still
      // falling back down the lane cannot be teleported onto it.
      const laneBall = balls.find((ball) => ball.inLane);
      if (laneBall && laneBall.y > 1120) {
        if (controls.plunger) {
          state.plungerCharge = Math.min(1, state.plungerCharge + sub / PLUNGER.chargeSeconds);
        } else if (controls.launch) {
          launchLaneBall(laneBall, Math.max(0.25, state.plungerCharge));
          events |= EVENT_LAUNCH;
        }
      } else {
        state.plungerCharge = 0;
      }

      for (let bi = balls.length - 1; bi >= 0; bi -= 1) {
        const ball = balls[bi];

        if (ball.onRamp >= 0) {
          // Riding the raised tube: the ball follows the path, collisions off.
          ball.onRamp += sub / RAMP.rideSeconds;
          if (ball.onRamp >= 1) {
            const end = rampAt(rampTotal);
            ball.x = end.x;
            ball.y = end.y;
            ball.vx = end.tx * RAMP.exitSpeed;
            ball.vy = end.ty * RAMP.exitSpeed;
            ball.onRamp = -1;
          } else {
            const at = rampAt(ball.onRamp * rampTotal);
            ball.x = at.x;
            ball.y = at.y;
            ball.vx = at.tx * (rampTotal / RAMP.rideSeconds);
            ball.vy = at.ty * (rampTotal / RAMP.rideSeconds);
          }
          continue;
        }

        ball.vy += GRAVITY * sub;
        const speed = length(ball.vx, ball.vy);
        if (speed > BALL.maxSpeed) {
          ball.vx = (ball.vx / speed) * BALL.maxSpeed;
          ball.vy = (ball.vy / speed) * BALL.maxSpeed;
        }
        ball.x += ball.vx * sub;
        ball.y += ball.vy * sub;

        for (const wall of WALLS) collideWall(ball, wall);
        collideFlipper(ball, 'left');
        collideFlipper(ball, 'right');

        if (!harmless) {
          for (let i = 0; i < BUMPERS.length; i += 1) {
            const bumper = BUMPERS[i];
            if (collideCircle(ball, bumper.x, bumper.y, bumper.r, bumper.kick, 0.3)) {
              bumperFlash[i] = 0.18;
              state.score += bumper.points;
              events |= EVENT_BUMPER;
            }
          }
          for (const sling of SLINGS) {
            if (collideCircle(ball, sling.x, sling.y, sling.r, sling.kick, 0.15)) {
              state.score += sling.points;
              events |= EVENT_SLING;
            }
          }
          for (let i = 0; i < TARGETS.length; i += 1) {
            if (collideTarget(ball, TARGETS[i], i)) {
              state.score += TARGETS[i].points;
              events |= EVENT_TARGET;
              if (targetsDown.every(Boolean)) {
                state.score += TARGETS_BONUS;
                for (let j = 0; j < targetsDown.length; j += 1) targetsDown[j] = false;
                if (state.reserve < 5) state.reserve += 1;
                showMessage(`TARGETS CLEAR +${TARGETS_BONUS} — EXTRA BALL`, 2.5);
                events |= EVENT_BONUS;
              }
            }
          }
          // Rollover lanes: light each one the ball rolls through.
          for (let i = 0; i < LANES.length; i += 1) {
            const inside = insideSensor(ball, LANES[i]);
            if (inside && !ball.lanesInside[i]) {
              ball.lanesInside[i] = true;
              if (!lanesLit[i]) {
                lanesLit[i] = true;
                state.score += LANES[i].points;
                events |= EVENT_LANE;
                if (lanesLit.every(Boolean)) {
                  state.score += LANES_BONUS;
                  for (let j = 0; j < lanesLit.length; j += 1) lanesLit[j] = false;
                  showMessage(`COMET LANES +${LANES_BONUS} — MULTIBALL!`, 2.5);
                  events |= EVENT_MULTIBALL;
                  const extra = newBall();
                  extra.inLane = false;
                  extra.x = 450;
                  extra.y = 200;
                  extra.vx = (random() - 0.5) * 120;
                  extra.vy = 240;
                  balls.push(extra);
                }
              }
            } else if (!inside) {
              ball.lanesInside[i] = false;
            }
          }
          // The comet star in the middle of the table.
          const starInside = insideSensor(ball, STAR);
          if (starInside && !ball.starInside) {
            ball.starInside = true;
            state.starHits += 1;
            state.score += STAR.points;
            events |= EVENT_LANE;
            if (state.starHits % STAR.hitsForBonus === 0) {
              state.score += STAR.bonus;
              showMessage(`COMET BONUS +${STAR.bonus}`, 2.5);
              events |= EVENT_BONUS;
            }
          } else if (!starInside) {
            ball.starInside = false;
          }
          // The ramp mouth: a fast ball is caught and rides the tube.
          if (insideSensor(ball, RAMP.mouth) && length(ball.vx, ball.vy) > RAMP.minSpeed) {
            ball.onRamp = 0;
            state.score += RAMP.points;
            showMessage(`RAMP +${RAMP.points}`, 1.8);
            events |= EVENT_RAMP;
          }
        }

        // A ball that has rolled into the shooter lane from above is back in the lane:
        // it waits on the floor to be launched again. A ball still rising out of a launch
        // (vy very negative) is not caught by this.
        if (!ball.inLane && ball.onRamp < 0 && ball.x > 812 && ball.y > 420 && ball.vy > -100) {
          ball.inLane = true;
        }

        // A ball that has sat still off the lane is wedged somewhere: nudge it loose
        // toward the middle of the table so play never stalls.
        if (!ball.inLane && ball.onRamp < 0) {
          if (length(ball.vx, ball.vy) < 25) {
            ball.idleTime += sub;
            if (ball.idleTime > 1.5) {
              ball.idleTime = 0;
              ball.vx += (450 - ball.x) * 0.4;
              ball.vy -= 140;
            }
          } else {
            ball.idleTime = 0;
          }
        }

        // The drain, or the bouncy floor of the title screen's backdrop.
        if (ball.y - ball.r > DRAIN_Y) {
          if (harmless) {
            ball.y = DRAIN_Y - ball.r;
            ball.vy = -Math.abs(ball.vy) * 0.8;
          } else if (state.saveTimer > 0) {
            state.saveTimer = 0;
            state.saveAvailable = false;
            ball.x = PLUNGER.x;
            ball.y = PLUNGER.restY;
            ball.vx = 0;
            ball.vy = 0;
            ball.inLane = true;
            ball.onRamp = -1;
            showMessage('BALL SAVED', 2);
            events |= EVENT_SAVE;
          } else {
            balls.splice(bi, 1);
            events |= EVENT_DRAIN;
            if (balls.length === 0) {
              if (serveBall()) {
                showMessage(`BALL ${BALLS_PER_GAME - state.reserve}`, 1.5);
              } else {
                events |= EVENT_OVER;
              }
            }
          }
        }
        // Never let a ball leave the table sideways: the walls should hold it, but a
        // numerical slip must drain, not escape.
        if (ball.x < -40 || ball.x > FIELD.width + 40 || ball.y < -40) {
          ball.x = clamp(ball.x, 60, FIELD.width - 60);
          ball.y = Math.max(ball.y, 60);
          ball.vx *= -0.5;
          ball.vy = Math.abs(ball.vy);
        }
      }
    }
    return events;
  }

  reset();
  return { state, reset, step, serveBall };
}
