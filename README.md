# SURUT / Runway 09

[![make.fun](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/c/best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/alqyverse/surut-runway-09/rank.svg)](https://make.fun/c/best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/alqyverse/surut-runway-09/reward.svg)](https://make.fun/c/best-open-world-game-20261224-0000)

An open-world rescue operation on Pulau Sela, built for the
[make.fun](https://make.fun) "best open world game" bounty.

The last plane sits at Apron 09 with its runway under flood water.
Drive the open jeep around one island with eight landmarks, shoot
signal reflectors to drain three flooded basins — each one turns a
genangan into a shortcut road and dries a slice of the runway —
pick up the Engineer, Navigator and Driver in any order, then run
the six-lamp runway inspection westward and fire the green flare
so the plane can take everyone home.

## Play

Open `game/index.html` in a desktop browser. No build step, no
network: every file is local. Or serve the repository root:

    node serve.ts        # then open http://localhost:8080

## Controls

- **WASD / arrows** — walk or drive
- **Space** — brake
- **E** — context action (drive, step out, pick up crew, open crate,
  call the jeep, start inspection, fire the flare)
- **Hold right-click** — aim the signal; **left-click** — fire a pulse
- **M** — full island map; click a landmark to pin your own route
- **R** — recover the jeep to the nearest road
- **Esc** — pause · **0** — sound on/off · **N** (in pause) — new operation

## The island

- **Apron 09 (H)** — hangar, the red-and-white plane, start and finish
- **Kincir Bakau (A)** — west flood gate; two reflectors split by crates
- **Desa Garam (G)** — salt village; the Engineer sharpens your aim
- **Bendungan Kembar (B)** — twin turbines; shoot in the bright window
- **Radar Puncak (N)** — the Navigator marks supply crates on the map
- **Derek Merah (C)** — red crane; reflectors in numbered order 1-2-3
- **Pasar Rakit (F)** — raft market; the Driver improves mud traction
- **Suar Timur (T)** — lighthouse; start of the 90-second inspection

Six supply crates hide off the main road. Two fit a searchlight,
all six add rescue stripes to the jeep. None are required to win.
Progress saves locally; best time and aim accuracy are tracked.

## Code

Plain Canvas 2D, no libraries, all art and sound generated in code.

- `game/world.js` — island definition: landmarks, roads, basins,
  route graph (Dijkstra), terrain sampling, seeded decoration
- `game/sim.js` — fixed-step simulation and mission state: movement,
  jeep, signal pulses, gates, crew, inspection, departure, saving
- `game/render.js` — diorama renderer, HUD, minimap and full map
- `game/main.js` — input, loop, Web Audio feedback, screenshot staging
- `main.ts` + `vendor/makefun-game.ts` — make.fun hand-in (kit files)

The drained state of each basin is a single bitmask: collision,
shortcut roads, the route graph and the minimap all derive from it,
so the world can never disagree with itself.

## License

MIT — see `LICENSE`. Original game, art, names and sounds.
