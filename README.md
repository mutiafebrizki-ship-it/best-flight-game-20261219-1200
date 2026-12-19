# Cinder Coast Patrol

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/mutiafebrizki-ship-it/best-flight-game-20261219-1200/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/mutiafebrizki-ship-it/best-flight-game-20261219-1200/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

A dusk patrol flight game in one Canvas 2D scene — no libraries, no network,
plays offline. You fly a twin-prop patrol plane down a curving cinder coast at
sunset: sea and sun-glitter to port, a winding river, patchwork fields,
lantern-lit towns, a sweeping lighthouse and snow-capped ridges on the
horizon. Thread the glowing rings in order, dodge hot-air balloons and survey
drones, watch fuel and hull, then finish every mission with a low, gear-down
pass over the lit runway 19.

Entry for the make.fun bounty
[Make the best flight game](https://make.fun/bounty/best-flight-game-20261219-1200).

## How to play

| Input | Action |
| --- | --- |
| `←` `→` / `A` `D`, or mouse | bank and turn |
| `↑` `↓` / `W` `S` | climb and descend |
| `Shift` / `Ctrl` (or `R` / `F`) | throttle up / down |
| `G` | landing gear up / down |
| `P` | pause |
| `M` | mute the synth engine |
| `Enter` / click | start and restart |

- Rings score more when you pass near their centre; consecutive hits build a
  combo. Missing a ring breaks the combo.
- Balloons and drones damage the hull — a close pass without touching earns
  a bonus instead.
- After the last ring, cross runway 19 low (under ~500 ft), aligned, with the
  gear down to complete the mission, refuel and repair. Missions get longer
  and windier: Ember Bay Circuit, Lantern Town Run, Snowline Crossing, Cinder
  Storm Patrol.
- The HUD is a real instrument set: compass strip with heading, speed and
  altitude tapes, vertical speed, fuel/throttle/hull bars, an attitude
  indicator and a sweeping radar with ring, hazard and runway blips.

## Run it

```sh
node serve.ts          # then open http://localhost:8080
```

Screenshot scenes are deterministic: append `?shot=cover&seed=19` (also
`title`, `ring`, `landing`) to pin the scene; see `shots.json`.

## Layout

- `game/index.html` — the page; `game/src/main.js` — the whole game
  (flight model, pseudo-3D coast renderer, HUD, WebAudio synth).
- `main.ts` — hand-in program: copies `game/` and `screenshots/` to
  `$MAKEFUN_OUTPUT_DIR` (default `/output`) and writes `dossier.json` with
  the vendored library in `vendor/makefun-game.ts`.
- `screenshots/` — four 1280×800 renders of the game (cover first).
- `serve.ts` — tiny local static server for `game/`.

Built for [make.fun](https://make.fun/?ref=yngr0441) bounties.
