// Neon Comet Pinball: everything on screen, and nothing else. The renderer paints the
// world's state onto a canvas: the table, its rails and lights, the flippers and the ball,
// the score, and the title, pause and game-over overlays. It keeps no game state of its
// own beyond the starfield it draws behind the table.

import {
  BALLS_PER_GAME,
  BUMPERS,
  DRAIN_Y,
  FIELD,
  FLIPPERS,
  FONT,
  LANES,
  PALETTE,
  PLUNGER,
  RAMP,
  SLINGS,
  STAR,
  TARGETS,
} from './config.js';

export const SCREEN_TITLE = 0;
export const SCREEN_PLAY = 1;
export const SCREEN_PAUSED = 2;
export const SCREEN_OVER = 3;

/** The starfield behind the table: fixed dots from a fixed seed, so every render agrees. */
function makeStars() {
  let a = 1234567;
  const next = () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const stars = [];
  for (let i = 0; i < 110; i += 1) {
    stars.push({ x: next() * FIELD.width, y: next() * FIELD.height, r: 0.6 + next() * 1.6, a: 0.15 + next() * 0.5 });
  }
  return stars;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function starPath(ctx, x, y, r) {
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const radius = i % 2 === 0 ? r : r * 0.45;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const px = x + radius * Math.cos(angle);
    const py = y + radius * Math.sin(angle);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const stars = makeStars();

  // The canvas is letterboxed, never stretched: it keeps the table's own 900x1280
  // shape and is centred in the window, so circles stay round on a tall phone.
  // (The old code let the CSS box fill the whole window while the backing store
  // kept the table's shape, so the browser stretched the picture vertically and
  // the table came out tall and warped.)
  let fittedWidth = 0;
  let fittedHeight = 0;
  function fit() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const scale = Math.min(window.innerWidth / FIELD.width, window.innerHeight / FIELD.height);
    const cssWidth = Math.floor(FIELD.width * scale);
    const cssHeight = Math.floor(FIELD.height * scale);
    if (cssWidth !== fittedWidth || cssHeight !== fittedHeight) {
      fittedWidth = cssWidth;
      fittedHeight = cssHeight;
      canvas.style.width = `${cssWidth}px`;
      canvas.style.height = `${cssHeight}px`;
      canvas.width = Math.round(cssWidth * dpr);
      canvas.height = Math.round(cssHeight * dpr);
    }
    ctx.setTransform(canvas.width / FIELD.width, 0, 0, canvas.height / FIELD.height, 0, 0);
    return scale * dpr;
  }

  function drawBackdrop() {
    ctx.fillStyle = PALETTE.backdrop;
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    for (const star of stars) {
      ctx.globalAlpha = star.a;
      ctx.fillStyle = '#cbd5e1';
      ctx.beginPath();
      ctx.arc(star.x, star.y, star.r, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  function drawTable(state) {
    // Table body: the outer boundary, so the outlane corners below the guides are
    // table, not empty background — a ball that slips past a flipper is inside the
    // table until it drains. The guides and flippers are drawn on top of it.
    ctx.fillStyle = PALETTE.table;
    ctx.beginPath();
    ctx.moveTo(860, 90);
    ctx.lineTo(860, 1240);
    ctx.lineTo(40, 1240);
    ctx.lineTo(40, 330);
    // Top arc: trace the ellipse over the table, not a straight diagonal.
    for (let deg = -180; deg <= 0; deg += 6) {
      const rad = (deg * Math.PI) / 180;
      ctx.lineTo(450 + 410 * Math.cos(rad), 330 + 240 * Math.sin(rad));
    }
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = PALETTE.tableEdge;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Neon rails, drawn where the physics walls are: the outer walls run to the
    // bottom, the guides start at the guides' own feet, and the top arc retraces
    // the physics arc (-180 to 0 degrees, over the top). The old retrace ran from
    // -78 to 180 degrees, so it cut straight through the middle of the table.
    ctx.strokeStyle = PALETTE.rail;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(860, 90);
    ctx.lineTo(860, 1240);
    ctx.moveTo(40, 330);
    ctx.lineTo(40, 1240);
    ctx.moveTo(40, 900);
    ctx.lineTo(295, 1095);
    ctx.moveTo(810, 900);
    ctx.lineTo(605, 1095);
    ctx.stroke();
    ctx.beginPath();
    for (let deg = -180; deg <= 0; deg += 6) {
      const rad = (deg * Math.PI) / 180;
      const x = 450 + 410 * Math.cos(rad);
      const y = 330 + 240 * Math.sin(rad);
      if (deg === -180) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();

    // Plunger lane divider and the lane floor.
    ctx.strokeStyle = PALETTE.railDim;
    ctx.lineWidth = 4;
    ctx.beginPath();
    // The divider tops out at y 420, where the ball exits into the playfield —
    // drawing it higher would show a wall the ball passes straight through.
    ctx.moveTo(810, 420);
    ctx.lineTo(810, 900);
    ctx.moveTo(810, 1150);
    ctx.lineTo(860, 1150);
    ctx.stroke();
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 20px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.save();
    ctx.translate(836, 700);
    ctx.rotate(Math.PI / 2);
    ctx.fillText('LAUNCH', 0, 0);
    ctx.restore();

    // The drain slot between the flippers.
    ctx.fillStyle = '#05070f';
    roundRect(ctx, 400, DRAIN_Y - 6, 100, 34, 8);
    ctx.fill();
    ctx.fillStyle = PALETTE.danger;
    ctx.font = `700 15px ${FONT}`;
    ctx.fillText('DRAIN', 450, DRAIN_Y + 18);
  }

  function drawRamp(state) {
    const points = state.rampPolyline;
    ctx.strokeStyle = 'rgba(192, 132, 252, 0.35)';
    ctx.lineWidth = 26;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.stroke();
    ctx.strokeStyle = PALETTE.ramp;
    ctx.lineWidth = 3;
    ctx.beginPath();
    points.forEach((p, i) => (i === 0 ? ctx.moveTo(p.x, p.y) : ctx.lineTo(p.x, p.y)));
    ctx.stroke();
    // The ramp mouth.
    ctx.strokeStyle = PALETTE.ramp;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(RAMP.mouth.x, RAMP.mouth.y, RAMP.mouth.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = PALETTE.ramp;
    ctx.font = `700 17px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('RAMP', RAMP.mouth.x, RAMP.mouth.y + RAMP.mouth.r + 22);
  }

  function drawLanes(state) {
    LANES.forEach((lane, i) => {
      const lit = state.lanesLit[i];
      ctx.beginPath();
      ctx.arc(lane.x, lane.y, lane.r, 0, Math.PI * 2);
      ctx.fillStyle = lit ? 'rgba(244, 114, 182, 0.5)' : 'rgba(244, 114, 182, 0.08)';
      ctx.fill();
      ctx.strokeStyle = lit ? PALETTE.lane : PALETTE.railDim;
      ctx.lineWidth = lit ? 5 : 3;
      ctx.stroke();
      ctx.fillStyle = lit ? '#fff1f2' : PALETTE.muted;
      ctx.font = `700 24px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(lane.letter, lane.x, lane.y + 1);
      ctx.textBaseline = 'alphabetic';
    });
    // The comet star: it fills in as its hits pile up toward the bonus.
    const progress = (state.starHits % 5) / 5;
    starPath(ctx, STAR.x, STAR.y, STAR.r + 6);
    ctx.fillStyle = `rgba(250, 204, 21, ${0.15 + 0.75 * progress})`;
    ctx.fill();
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 3;
    ctx.stroke();
  }

  function drawBumpers(state) {
    BUMPERS.forEach((bumper, i) => {
      const flash = state.bumperFlash[i] > 0;
      const gradient = ctx.createRadialGradient(
        bumper.x - 8, bumper.y - 10, 4,
        bumper.x, bumper.y, bumper.r + 6,
      );
      gradient.addColorStop(0, flash ? '#fff1f2' : '#fda4af');
      gradient.addColorStop(0.55, PALETTE.bumper);
      gradient.addColorStop(1, '#881337');
      ctx.beginPath();
      ctx.arc(bumper.x, bumper.y, bumper.r, 0, Math.PI * 2);
      ctx.fillStyle = gradient;
      ctx.fill();
      ctx.strokeStyle = flash ? '#ffffff' : '#e11d48';
      ctx.lineWidth = flash ? 5 : 3;
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,0.85)';
      ctx.font = `700 15px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText('100', bumper.x, bumper.y + 5);
    });
  }

  function drawSlings() {
    SLINGS.forEach((sling) => {
      ctx.beginPath();
      ctx.moveTo(sling.x - 30, sling.y - 22);
      ctx.lineTo(sling.x + 30, sling.y - 22);
      ctx.lineTo(sling.x, sling.y + 26);
      ctx.closePath();
      ctx.fillStyle = '#164e63';
      ctx.fill();
      ctx.strokeStyle = PALETTE.rail;
      ctx.lineWidth = 3;
      ctx.stroke();
    });
  }

  function drawTargets(state) {
    TARGETS.forEach((target, i) => {
      const down = state.targetsDown[i];
      ctx.fillStyle = down ? PALETTE.targetDown : PALETTE.target;
      roundRect(ctx, target.x, target.y + (down ? 8 : 0), target.w, target.h, 4);
      ctx.fill();
      if (!down) {
        ctx.strokeStyle = '#d9f99d';
        ctx.lineWidth = 2;
        ctx.stroke();
      }
    });
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 16px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.fillText('DROP TARGETS — ALL THREE FOR +500 AND AN EXTRA BALL', 250, 770);
  }

  function drawFlippers(state) {
    const drawOne = (side) => {
      const flipper = state.flippers[side];
      const pivot = FLIPPERS[side];
      const tipX = pivot.x + FLIPPERS.length * Math.cos(flipper.angle);
      const tipY = pivot.y + FLIPPERS.length * Math.sin(flipper.angle);
      ctx.strokeStyle = PALETTE.flipperEdge;
      ctx.lineWidth = 24;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(pivot.x, pivot.y);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();
      ctx.strokeStyle = PALETTE.flipper;
      ctx.lineWidth = 18;
      ctx.beginPath();
      ctx.moveTo(pivot.x, pivot.y);
      ctx.lineTo(tipX, tipY);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(pivot.x, pivot.y, 13, 0, Math.PI * 2);
      ctx.fillStyle = PALETTE.flipperEdge;
      ctx.fill();
    };
    drawOne('left');
    drawOne('right');
  }

  function drawBalls(state) {
    for (const ball of state.balls) {
      const onRamp = ball.onRamp >= 0;
      const radius = onRamp ? ball.r * 0.8 : ball.r;
      // Motion blur: a short trail behind the ball.
      const speed = Math.hypot(ball.vx, ball.vy);
      if (speed > 60) {
        const nx = ball.vx / speed;
        const ny = ball.vy / speed;
        const gradient = ctx.createLinearGradient(
          ball.x, ball.y,
          ball.x - nx * 34, ball.y - ny * 34,
        );
        gradient.addColorStop(0, 'rgba(125, 211, 252, 0.55)');
        gradient.addColorStop(1, 'rgba(125, 211, 252, 0)');
        ctx.strokeStyle = gradient;
        ctx.lineWidth = radius * 1.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ball.x, ball.y);
        ctx.lineTo(ball.x - nx * 34, ball.y - ny * 34);
        ctx.stroke();
      }
      const glow = ctx.createRadialGradient(ball.x, ball.y, 1, ball.x, ball.y, radius + 10);
      glow.addColorStop(0, '#ffffff');
      glow.addColorStop(0.5, PALETTE.ballGlow);
      glow.addColorStop(1, 'rgba(125, 211, 252, 0)');
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, radius + 10, 0, Math.PI * 2);
      ctx.fillStyle = glow;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(ball.x, ball.y, radius, 0, Math.PI * 2);
      ctx.fillStyle = PALETTE.ball;
      ctx.fill();
    }
  }

  function drawHud(state, best) {
    const ballNumber = BALLS_PER_GAME - state.reserve;
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 18px ${FONT}`;
    ctx.fillText('SCORE', 24, 34);
    ctx.fillStyle = PALETTE.gold;
    ctx.font = `700 40px ${FONT}`;
    ctx.fillText(state.score.toLocaleString('en-US'), 24, 72);
    ctx.textAlign = 'right';
    ctx.fillStyle = PALETTE.muted;
    ctx.font = `600 18px ${FONT}`;
    ctx.fillText(`BALL ${Math.max(ballNumber, 1)} / ${BALLS_PER_GAME}`, FIELD.width - 24, 34);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `700 26px ${FONT}`;
    ctx.fillText(`BEST ${Math.max(best, state.score).toLocaleString('en-US')}`, FIELD.width - 24, 68);

    // Ball-save light.
    if (state.saveTimer > 0) {
      ctx.fillStyle = '#22c55e';
      ctx.font = `700 20px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.fillText(`BALL SAVE ${Math.ceil(state.saveTimer)}`, FIELD.width / 2, 44);
    }
    // Plunger power meter while charging.
    const laneBall = state.balls.find((ball) => ball.inLane);
    if (laneBall && state.plungerCharge > 0) {
      const x = 868;
      const top = 920;
      const height = 220;
      ctx.fillStyle = 'rgba(255,255,255,0.12)';
      roundRect(ctx, x, top, 14, height, 7);
      ctx.fill();
      ctx.fillStyle = PALETTE.gold;
      const fill = state.plungerCharge * height;
      roundRect(ctx, x, top + height - fill, 14, fill, 7);
      ctx.fill();
    }
    // The message banner.
    if (state.message !== '') {
      ctx.font = `700 34px ${FONT}`;
      const width = ctx.measureText(state.message).width + 48;
      ctx.fillStyle = 'rgba(7, 10, 22, 0.85)';
      roundRect(ctx, FIELD.width / 2 - width / 2, 600, width, 58, 12);
      ctx.fill();
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.fillStyle = PALETTE.gold;
      ctx.textAlign = 'center';
      ctx.fillText(state.message, FIELD.width / 2, 640);
    }
  }

  function drawOverlay(title, lines, accent) {
    ctx.fillStyle = 'rgba(7, 10, 22, 0.72)';
    ctx.fillRect(0, 0, FIELD.width, FIELD.height);
    ctx.textAlign = 'center';
    ctx.fillStyle = accent;
    ctx.font = `700 84px ${FONT}`;
    ctx.fillText(title, FIELD.width / 2, 560);
    ctx.fillStyle = PALETTE.text;
    ctx.font = `400 26px ${FONT}`;
    lines.forEach((line, i) => {
      ctx.fillText(line, FIELD.width / 2, 630 + i * 40);
    });
  }

  function draw(state, screen, best) {
    fit();
    drawBackdrop();
    drawTable(state);
    drawRamp(state);
    drawLanes(state);
    drawBumpers(state);
    drawSlings();
    drawTargets(state);
    drawFlippers(state);
    drawBalls(state);
    drawHud(state, best);
    if (screen === SCREEN_TITLE) {
      drawOverlay('NEON COMET', [
        'A pinball table among the stars.',
        'Left / Right arrows or Z and / to flip — or tap each side.',
        'Hold SPACE to charge the plunger, release to launch — or just tap.',
        'Light C-O-M for multiball. Ride the ramp. Clear the targets.',
        'Press SPACE or tap to start.',
      ], PALETTE.rail);
    } else if (screen === SCREEN_PAUSED) {
      drawOverlay('PAUSED', ['Press P or SPACE to keep playing.'], PALETTE.text);
    } else if (screen === SCREEN_OVER) {
      drawOverlay('GAME OVER', [
        `Final score: ${state.score.toLocaleString('en-US')}`,
        `Best: ${Math.max(best, state.score).toLocaleString('en-US')}`,
        'Press SPACE or tap to play again.',
      ], PALETTE.danger);
    }
  }

  return { draw };
}
