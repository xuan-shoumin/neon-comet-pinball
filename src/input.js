// Keyboard and pointer input for pinball. Flippers are held keys (left: ArrowLeft or Z,
// right: ArrowRight or Slash; a pointer held on the left or right half of the table does
// the same), so a flipper stays up while its key is held and drops when it is released.
// One-shot presses (launch the plunger, start or restart, pause) are queued as bit flags
// and taken once by the loop, so a press between two frames is never lost or counted twice.

export const ACTION_CONFIRM = 1;
export const ACTION_PAUSE = 2;
export const ACTION_LAUNCH = 4;

const LEFT_KEYS = new Set(['ArrowLeft', 'KeyZ']);
const RIGHT_KEYS = new Set(['ArrowRight', 'Slash']);
const CONFIRM_KEYS = new Set(['Enter']);
const PLUNGER_KEYS = new Set(['Space']);
const PAUSE_KEYS = new Set(['KeyP', 'Escape']);

export function createInput(target) {
  let leftHeld = false;
  let rightHeld = false;
  let plungerHeld = false;
  let actions = 0;
  const pointers = new Map();

  function pressLeft() {
    leftHeld = true;
  }
  function releaseLeft() {
    leftHeld = false;
  }
  function pressRight() {
    rightHeld = true;
  }
  function releaseRight() {
    rightHeld = false;
  }

  window.addEventListener('keydown', (event) => {
    if (LEFT_KEYS.has(event.code)) pressLeft();
    else if (RIGHT_KEYS.has(event.code)) pressRight();
    else if (PLUNGER_KEYS.has(event.code)) {
      if (!event.repeat) plungerHeld = true;
    } else if (CONFIRM_KEYS.has(event.code)) {
      if (!event.repeat) actions |= ACTION_CONFIRM;
    } else if (PAUSE_KEYS.has(event.code)) {
      if (!event.repeat) actions |= ACTION_PAUSE;
    } else return;
    event.preventDefault();
  });
  window.addEventListener('keyup', (event) => {
    if (LEFT_KEYS.has(event.code)) releaseLeft();
    else if (RIGHT_KEYS.has(event.code)) releaseRight();
    else if (PLUNGER_KEYS.has(event.code)) {
      plungerHeld = false;
      actions |= ACTION_LAUNCH;
    }
  });
  // A key released while the tab is hidden never sends keyup: let go of everything on blur.
  window.addEventListener('blur', () => {
    leftHeld = false;
    rightHeld = false;
    plungerHeld = false;
    pointers.clear();
  });

  function pointerSide(event) {
    const rect = target.getBoundingClientRect();
    return event.clientX - rect.left < rect.width / 2 ? 'left' : 'right';
  }
  target.addEventListener('pointerdown', (event) => {
    const side = pointerSide(event);
    pointers.set(event.pointerId, side);
    if (side === 'left') pressLeft();
    else pressRight();
    // A tap also starts the game from the title or game-over screen.
    actions |= ACTION_CONFIRM;
    event.preventDefault();
  });
  function pointerUp(event) {
    const side = pointers.get(event.pointerId);
    if (side === undefined) return;
    pointers.delete(event.pointerId);
    if (side === 'left' && ![...pointers.values()].includes('left')) releaseLeft();
    if (side === 'right' && ![...pointers.values()].includes('right')) releaseRight();
  }
  target.addEventListener('pointerup', pointerUp);
  target.addEventListener('pointercancel', pointerUp);

  return {
    /** Held flipper state, as { left, right, plunger }. */
    held() {
      return { left: leftHeld, right: rightHeld, plunger: plungerHeld };
    },
    /** The one-shot presses since the last call, as ACTION_* flags. */
    takeActions() {
      const taken = actions;
      actions = 0;
      return taken;
    },
  };
}
