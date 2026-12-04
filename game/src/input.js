// Keyboard and pointer input. The sim reads a plain input record each step;
// one-shot actions (ping, confirm, pause) are consumed on the first step
// that sees them and then cleared, so a fast display never replays a press.
export function createInput() {
  return {
    up: false, down: false, left: false, right: false,
    ping: false, confirm: false, pause: false, restart: false,
    choice: -1,
    pointerX: 0, pointerY: 0, pointerPing: false, pointerDown: false,
  };
}

const KEYMAP = {
  KeyW: 'up', ArrowUp: 'up',
  KeyS: 'down', ArrowDown: 'down',
  KeyA: 'left', ArrowLeft: 'left',
  KeyD: 'right', ArrowRight: 'right',
};

export function attachInput(input, element) {
  const down = (e) => {
    if (KEYMAP[e.code] !== undefined) {
      input[KEYMAP[e.code]] = true;
      e.preventDefault();
    } else if (e.code === 'Space') {
      input.ping = true;
      e.preventDefault();
    } else if (e.code === 'Enter') {
      input.confirm = true;
    } else if (e.code === 'Escape' || e.code === 'KeyP') {
      input.pause = true;
    } else if (e.code === 'KeyR') {
      input.restart = true;
    } else if (e.code === 'Digit1' || e.code === 'Numpad1') {
      input.choice = 0;
    } else if (e.code === 'Digit2' || e.code === 'Numpad2') {
      input.choice = 1;
    } else if (e.code === 'Digit3' || e.code === 'Numpad3') {
      input.choice = 2;
    }
  };
  const up = (e) => {
    if (KEYMAP[e.code] !== undefined) input[KEYMAP[e.code]] = false;
  };
  const move = (e) => {
    const r = element.getBoundingClientRect();
    input.pointerX = (e.clientX - r.left) * (element.width / r.width);
    input.pointerY = (e.clientY - r.top) * (element.height / r.height);
  };
  const click = (e) => {
    move(e);
    input.pointerDown = true;
    input.pointerPing = true;
  };
  // Keys listen on the window: the canvas only has focus after a click,
  // and a player who presses Enter on load must still launch the game.
  window.addEventListener('keydown', down);
  window.addEventListener('keyup', up);
  element.addEventListener('pointermove', move);
  element.addEventListener('pointerdown', click);
  element.setAttribute('tabindex', '0');
  return () => {
    window.removeEventListener('keydown', down);
    window.removeEventListener('keyup', up);
    element.removeEventListener('pointermove', move);
    element.removeEventListener('pointerdown', click);
  };
}

// Thrust direction from held keys, normalized so diagonal flight is not faster.
export function thrustVector(input) {
  let x = 0;
  let y = 0;
  if (input.left) x -= 1;
  if (input.right) x += 1;
  if (input.up) y -= 1;
  if (input.down) y += 1;
  if (x === 0 && y === 0) return null;
  const len = Math.sqrt(x * x + y * y);
  return { x: x / len, y: y / len };
}

// Clear every one-shot flag after the step consumed it.
export function clearOneShots(input) {
  input.ping = false;
  input.confirm = false;
  input.pause = false;
  input.restart = false;
  input.choice = -1;
  input.pointerPing = false;
  input.pointerDown = false;
}
