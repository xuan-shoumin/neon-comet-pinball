# Neon Comet Pinball

A neon-themed pinball game that runs in any desktop browser. No build step, no network requests, no install — open `index.html` and play.

![Title screen](screenshots/1-start.jpg)
![Gameplay](screenshots/2-play.jpg)

## Play

Open `index.html` in a browser, or play it hosted here once GitHub Pages is on.

**Controls**

- Left / Right arrow keys, or `Z` and `/` — flippers
- Hold `Space` to charge the plunger, release to launch
- Mouse: hold the left or right half of the table to flip

## Features

- Snappy flippers, three pop bumpers, and a raised ramp
- Rollover lanes that spell C-O-M for multiball
- Drop targets for an extra ball, a comet star bonus, a plunger, and a ball save
- Sound effects, title / play / paused / game-over screens
- Best score saved locally

![Ramp shot](screenshots/3-ramp.jpg)
![Game over](screenshots/4-end.jpg)

## Source

`index.html` is the whole game in one self-contained file. The readable source lives in `src/`:

- `main.js` — boot and the game loop
- `world.js` — table, physics, scoring
- `render.js` — canvas drawing
- `input.js` — keyboard and mouse
- `sound.js` — sound effects
- `config.js`, `random.js`, `shots.js` — tuning, randomness, screenshot staging

## Origin

Built in December 2026 as a browser pinball game. MIT licensed — see `LICENSE`.
