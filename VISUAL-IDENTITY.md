# VISUAL-IDENTITY.md — ECHOVOID: real-planet / real-ship look

Status: APPROVED by Ratna (master) 2026-12-04 19:36 WIB — "Terapkan sekarang ke build".
Applies to: `workspace/makefun/space-exploration/` (entry session, opened 19:00 WIB).
Constraint: implement AFTER the Builder fix round + QA re-test go quiet.
Never submit. QA re-test + Roman readiness gate still own the submit decision.

## Why

Audit 19:35 WIB (DESIGN.md, config.js, world.js, render.js, palette.js):
- Ship is a generic bone-white dart (drawShipShape, radius 10). No model, no name, no antenna.
- All 7 planets render as the same amber circle; only TYPE_TINT + name differ.
  Judge screenshots cannot tell the planets apart by shape.
- Fix: give every planet a real planet's visual signature, and model the ship
  on Voyager 1 — drawn as original Canvas 2D vector art that imitates the
  *features* of real bodies, never copying anyone's image.

## Ship — Voyager-style probe (render.js drawShipShape)

- Keep radius ~10-12, bone body (#E8E6D9), cyan outline (#7DF9FF).
- Shape, facing the direction of travel (angle): small bus (short diamond /
  rectangle body), one high-gain dish (open arc + small circle) at the front,
  two thin booms trailing behind, one short RTG boom to the side.
- The ping ring must originate from the dish: the dish IS the echo sender.
- Must stay readable at 10px scale and in a still screenshot. No new colors.
- Title screen ship (drawTitle, scale 3.2) uses the same shape, larger.

## Planets — one signature each (render.js drawPlanet, keyed by planet name)

Add a `look` field to each entry in config.js PLANETS; drawPlanet switches on
it. Reuse only existing palette colors (PALETTE + TYPE_TINT); no new hues
unless a single justified exception is documented in palette.js.

| Planet | Type | Real signature (2D vector) |
|---|---|---|
| KESTREL'S REST | garden | Earth: blue-green base (ice tint + garden tint), 2-3 thin white cloud arcs |
| VIREO | garden | Venus: pale cream base (bone at low alpha over amber), 2 soft swirl arcs |
| THRENODY | forge | Jupiter: 3 horizontal bands (forge tint / amber / bone-dark) + one red spot (danger red) |
| EMBERFALL | forge | Mars: red-orange base (forge tint), one dark patch, small white polar cap |
| SALTGLASS | relic | Mercury: gray base (bone at ~0.55 alpha over deep), 3-4 small crater circles |
| NINTH LANTERN | ice | Neptune: deep blue base (deepSoft + ice tint), one dark storm spot, one faint band |
| THE HOLLOW | relic | Saturn: amber body + thin ring ellipse (amber outline, extends just past radius) |

Rules:
- Mapped planets keep the cyan chart ring + "charted" label; revealed-but-unmapped
  keep the pulsing echo ring. Labels unchanged.
- Drawing must stay a pure function of sim state: NO Math.random, NO Date.now
  in render. The existing revealed-ring pulse (sin(tick)) may stay.
- Planet radius is seeded (15-24); signatures must scale with p.radius.
- Ring of THE HOLLOW must not overlap the planet name label above it.

## Verification after implementing

1. Retake all 4 screenshots with the existing tooling (home Chrome first,
   `~/chrome-home/extracted/opt/google/chrome/chrome`, Playwright Firefox
   fallback). Each must stay <= 256 KiB. Watch 02: it was 251,479 bytes
   (96% of limit) BEFORE this change — richer art may push it over; if so,
   simplify the art (fewer arcs/craters), never shrink the canvas.
2. Run main.ts twice; both runs must write byte-identical dossier output
   (determinism). No console errors in a live play run.
3. Read the 4 new screenshots visually: every planet distinguishable by shape
   at a glance, ship reads as a probe with a dish, HUD/log still readable.
4. Write what changed + new screenshot sizes into ~/memory/2026-12-04.md
   (append only, never edit MEMORY.md). Do NOT touch main.ts, dossier,
   owner.json, LICENSE, README, or any submit step.

## Out of scope

- No gameplay, fuel, scoring, or hazard changes. No new files in game/ beyond
  what render.js/palette.js/config.js need. No network, no fonts, no emoji,
  no em dash, no copied images.
