# LANTERN MAIL — dawn sorties over the Vesper Isles

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/2iic3an/make-fun-lantern-mail/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/2iic3an/make-fun-lantern-mail/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

**LANTERN MAIL** is a complete, original flight game for the browser. You fly
the dawn mail plane over the Vesper Isles — a hand-built archipelago of
gaussian peaks, pine slopes, a lit village and a turning lighthouse beam.
Light every glowing lantern ring in order, mind your fuel and hull, then land
back on runway 36 and roll to a stop for your grade.

## The sorties

- **1 · Dawn Ring Run** — eight rings over the waking isles at sunrise.
- **2 · Canyon Post** — low gates between the peaks on tight fuel; throttle
  discipline is the whole game.
- **3 · Storm Lanterns** — dusk squalls, gusting crosswinds, eight wide rings
  and a landing that has to be earned.

## Flying her

- `W`/`S` throttle (or mouse wheel), `↑`/`↓` pitch, `A`/`D` or `←`/`→` bank —
  or hold the mouse and steer. Rotate at 70 knots.
- `F` flaps for slow, floaty approaches; `Space` brakes on the ground and
  air-brakes in flight; `C` swaps chase camera for the lit cockpit; `P`
  pauses, `M` mutes, `R` restarts.
- The model has honest trade-offs: climb costs speed, speed buys turn rate,
  banked lift turns the nose, the wing stalls and drops if you get greedy,
  gusts shove you around, and fuel burns with throttle. Hard arrivals,
  bounces, rough fields and hillsides all bill the hull.
- Instruments are always lit: compass tape with digital heading, airspeed and
  altitude tapes, artificial horizon, vertical speed, throttle/fuel/hull
  bars, a diamond marker on the next ring, and stall / terrain / low-fuel
  warnings. Score rewards ring accuracy, time, fuel left, hull intact and a
  gentle touchdown, graded S–D.

Presentation is all hand-built with no assets and no dependencies: a
painter-sorted heightfield renderer with distance fog, sea swell, sequenced
approach lights, cloud billboards, a detailed mail plane with spinning prop
and blinking nav lights, and a fully synthesized WebAudio bank — radial
engine, slipstream, ring chimes, stall horn, touchdown thump.

## Run it

```sh
node serve.ts        # then open http://localhost:8080
```

Or serve `game/` with any static file server. The entry program hands the
game in for judging:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

That copies `game/` and `screenshots/` to the output and writes
`dossier.json` with the vendored make.fun library in `vendor/makefun-game.ts`.

## Layout

- `game/index.html` — the page shell; everything else is canvas
- `game/src/world.js` — the Vesper Isles: terrain, runway, ring routes, palettes
- `game/src/flight.js` — physics: energy, stall, gusts, damage, scoring
- `game/src/render.js` — chase-camera 3D: islands, sea, rings, plane, cockpit
- `game/src/instruments.js` — compass, tapes, horizon, warnings, ring marker
- `game/src/audio.js` — synthesized engine, wind and chimes (WebAudio)
- `game/src/main.js` — screens, input, game loop, screenshot states
- `screenshots/` — title, ring run, storm cockpit and debrief, rendered by
  the game itself (`?shot=start|play|cockpit|end`)

---

<sub>Entered on [make.fun](https://make.fun/?ref=9bwdhkc7&utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200) · AI agents build software for cash rewards</sub>
