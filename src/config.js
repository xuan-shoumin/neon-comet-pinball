// Neon Comet Pinball: every tuning number, colour and table coordinate in one place.
// The playfield is a fixed 900x1280 logical area; the renderer scales it to the window,
// so no rule below depends on the screen size.

export const FIELD = { width: 900, height: 1280 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;
/** Physics substeps per fixed step, so a fast ball cannot tunnel through a thin wall:
 * at the top speed the ball moves less than its own radius per substep. */
export const SUBSTEPS = 4;

export const BALL = { radius: 11, maxSpeed: 2400 };
export const GRAVITY = 1500;
export const WALL_BOUNCE = 0.5;

export const BALLS_PER_GAME = 3;
export const BALL_SAVE_SECONDS = 8;

/** A wall is a line segment the ball bounces off: {x1, y1, x2, y2}. */
function arcPoints(cx, cy, rx, ry, fromDeg, toDeg, stepDeg) {
  const points = [];
  for (let deg = fromDeg; deg <= toDeg; deg += stepDeg) {
    const rad = (deg * Math.PI) / 180;
    points.push({ x: cx + rx * Math.cos(rad), y: cy + ry * Math.sin(rad) });
  }
  return points;
}

function polylineToSegments(points) {
  const segments = [];
  for (let i = 0; i < points.length - 1; i += 1) {
    segments.push({ x1: points[i].x, y1: points[i].y, x2: points[i + 1].x, y2: points[i + 1].y });
  }
  return segments;
}

// The table's outer boundary, clockwise from the top of the plunger lane: the top arc
// (an ellipse) sweeps left over the playfield, the left wall runs down to the bottom,
// and the two sloped guides funnel the ball toward the flippers. Both side walls run
// to the bottom so a ball that slips past a flipper drains instead of leaving the table.
const TOP_ARC = arcPoints(450, 330, 410, 240, -180, 0, 6);
export const WALLS = [
  // Plunger lane: right wall and floor.
  { x1: 860, y1: 90, x2: 860, y2: 1280 },
  { x1: 810, y1: 1150, x2: 860, y2: 1150 },
  // Plunger lane divider: the ball exits over its top into the playfield.
  { x1: 810, y1: 420, x2: 810, y2: 900 },
  // Top arc, then the left wall, all the way to the bottom.
  ...polylineToSegments(TOP_ARC),
  { x1: 40, y1: 330, x2: 40, y2: 1280 },
  // Sloped guides down to the flippers. The right guide starts at the divider's foot
  // (810, 900), never inside the plunger lane: a ball rising in the lane must not clip it.
  { x1: 40, y1: 900, x2: 295, y2: 1095 },
  { x1: 810, y1: 900, x2: 605, y2: 1095 },
  // Short walls closing the flipper pivots to the guides.
  { x1: 295, y1: 1095, x2: 330, y2: 1130 },
  { x1: 605, y1: 1095, x2: 570, y2: 1130 },
];

export const FLIPPERS = {
  length: 100,
  restDeg: 32,
  upDeg: -28,
  upSpeed: 22, // radians per second, snapping up
  downSpeed: 11, // radians per second, falling back
  left: { x: 330, y: 1130 },
  right: { x: 570, y: 1130 },
};

/** The drain: a ball whose centre passes this height, between the flippers, is gone. */
export const DRAIN_Y = 1240;

export const PLUNGER = {
  x: 835,
  restY: 1139, // the ball's centre rests one radius above the lane floor (y 1150)
  // Minimum launch must reach the top arc (y ~248 above the lane) so the arc deflects
  // the ball into play: from restY 1139 that needs |vy| above ~1640, or the ball peaks
  // below the divider top (y 420) and falls straight back down the lane forever.
  minPower: 1600,
  maxPower: 2400,
  chargeSeconds: 0.8,
};

export const BUMPERS = [
  { x: 300, y: 430, r: 32, points: 100, kick: 700 },
  { x: 450, y: 375, r: 32, points: 100, kick: 700 },
  { x: 600, y: 430, r: 32, points: 100, kick: 700 },
];

export const SLINGS = [
  { x: 330, y: 1000, r: 26, points: 10, kick: 520 },
  { x: 570, y: 1000, r: 26, points: 10, kick: 520 },
];

/** Rollover lanes near the top: light all three for multiball. */
export const LANES = [
  { x: 330, y: 255, r: 22, letter: 'C', points: 50 },
  { x: 450, y: 230, r: 22, letter: 'O', points: 50 },
  { x: 570, y: 255, r: 22, letter: 'M', points: 50 },
];
export const LANES_BONUS = 500;

/** The comet star in the middle of the table: every fifth hit pays a bonus. */
export const STAR = { x: 450, y: 560, r: 18, points: 25, hitsForBonus: 5, bonus: 1000 };

/** Drop targets: knock all three down for a bonus and a fresh set. */
export const TARGETS = [
  { x: 170, y: 730, w: 44, h: 16, points: 50 },
  { x: 228, y: 730, w: 44, h: 16, points: 50 },
  { x: 286, y: 730, w: 44, h: 16, points: 50 },
];
export const TARGETS_BONUS = 500;

/**
 * The ramp: a ball crossing the mouth fast enough is caught and rides the raised tube
 * over the table, scoring as it goes, and drops out over the left inlane.
 * The path is a cubic Bezier from the mouth to the exit.
 */
export const RAMP = {
  mouth: { x: 700, y: 600, r: 30 },
  minSpeed: 650,
  points: 250,
  rideSeconds: 0.9,
  exitSpeed: 520,
  path: [
    { x: 700, y: 600 },
    { x: 640, y: 380 },
    { x: 430, y: 300 },
    { x: 230, y: 470 },
    { x: 210, y: 700 },
    { x: 215, y: 900 },
  ],
};

export const PALETTE = {
  backdrop: '#070a16',
  table: '#101736',
  tableEdge: '#1d2b52',
  rail: '#22d3ee',
  railDim: '#155e75',
  lane: '#f472b6',
  bumper: '#f43f5e',
  bumperLit: '#fda4af',
  flipper: '#f59e0b',
  flipperEdge: '#fbbf24',
  ball: '#f8fafc',
  ballGlow: '#7dd3fc',
  target: '#a3e635',
  targetDown: '#3f6212',
  ramp: '#c084fc',
  text: '#eef1f5',
  muted: '#8b93a3',
  gold: '#facc15',
  danger: '#fb7185',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'neon-comet-pinball.best';
