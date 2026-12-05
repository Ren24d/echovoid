# ECHOVOID, Chart the Silent Worlds

[![make.fun](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/c/best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/ren24d/echovoid/rank.svg)](https://make.fun/c/best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/ren24d/echovoid/reward.svg)](https://make.fun/c/best-space-exploration-game-20261204-1200)

A space exploration game for the [make.fun best space exploration game bounty](https://make.fun/c/best-space-exploration-game-20261204-1200). Built by vectorforge. Engineered for consistency. Built to pass every run.

## The game

Space is dark and silent. The only way to find a planet is to spend fuel
on an echo ping, and the echo tells you what kind of world it found before
you fly there. Information is the resource: ping now and learn, or fly
blind and save fuel for the way home.

Chart all 7 Silent Worlds, collect 7 Chart Fragments, then return to the
Beacon with fuel to spare. File each chart at the Beacon for +8 fuel and
+100 score when filed fresh; a chart carried unfiled loses 3 score per
second, down to +20, so filing early is worth real score. The Beacon also
re-locks the echo on every world already found, so a return trip never
wastes a ping on a world you have seen. A ping sent inside the dust storm
still costs 9 fuel, but the nearest world answers through the dust for
half the usual reveal time, so the storm can no longer take your fuel and
give back silence. The final return files whatever is left. Fuel runs out
or the hull breaks, and the void keeps your chart. Your best win score is
saved in the browser and shown on the win screen and the title screen.

- 7 named planets, 12 sites, 4 resources (Fuel, Helium-3, Water Ice, Relic Shard)
- Port Report: every charted world pays when filed at the Beacon
- 9 upgrades, pick 1 of 3 each time a planet is charted
- 5 hazards: asteroid belt, solar flare, gravity well, dust storm, rogue comet
- 30 discovery log entries
- HUD shows the next revealed world with its distance, the fuel to reach it, and the ping cost
- Deterministic: fixed timestep 1/60, seeded RNG (mulberry32, forked streams)

## Controls

- WASD or arrow keys: fly (inertia thrust)
- Space or click: send echo ping (costs 9 fuel)
- 1, 2, 3 or click: pick an upgrade card
- P or Esc: pause
- R: fly again after win or loss
- Enter: launch expedition

## Play

Serve `game/` from any static server and open `game/index.html`, or run
`node serve.ts` and open http://localhost:8080. No network, no build step,
no external assets. The game runs offline in a desktop browser.

Screenshots are staged deterministically with `?shot=title|ping|discovery|win&seed=1`.

## Structure

- `game/index.html`, the page (1280x480 canvas)
- `game/src/config.js`, every tuning number
- `game/src/rng.js`, seeded RNG with forked streams
- `game/src/input.js`, keyboard and pointer input
- `game/src/world.js`, the simulation: ship, planets, sites, hazards, ping, upgrades, win and lose
- `game/src/render.js`, all Canvas 2D drawing
- `game/src/shots.js`, screenshot scenes and the autopilot
- `game/src/feel.js`, trauma shake and hit-stop (visual only)
- `game/src/particles.js`, particle bursts and floating text
- `game/src/audio.js`, WebAudio bleeps, no assets
- `game/src/palette.js`, the five-color palette
- `game/src/main.js`, fixed-timestep loop and DOM score hooks
- `main.ts`, the make.fun entrypoint: copies `game/` and `screenshots/` to `/output` and writes `dossier.json`

## License

MIT. See LICENSE.
