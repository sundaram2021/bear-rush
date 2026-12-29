# Bear Rush

A third-person, endless mountain hunt built with Three.js, TypeScript and WebGL 2. Play as a grizzly, follow the river, chase wildlife and find all eight foods before the mountain takes its toll.

![Bear Rush title artwork showing a grizzly in a mountain stream](public/assets/title.webp)

*Title artwork. The playable valley and animals are rendered in real time.*

## First hunt

Walk into the honeycomb straight ahead. Then get close to an animal. **When the marker turns green, press Space, click or tap Hunt once.** The bear turns toward the marked animal and takes a short lunge. You can attack from a standstill or mid-sprint.

- Land animals come into reach at **5.8 m**. The amber bar shows how tired the animal is. You can attack even when the bar is empty.
- Salmon come into reach at **4.2 m**. Follow the ripples and use the same button from the bank or in the water. The bear dips down, catches the salmon and lifts it in its jaws.
- If two animals are close, point the camera toward the one you want. Check the green label before pressing. Trees, boulders and trenches can block a strike.

The north-up map shows recent sightings. The blue arrow shows where your scent travels. Approach with the wind blowing **toward you**. Amber bars mark floating logs. Avoid poisonous mushrooms, traps and trench edges. At zero health the run ends. Use **Pause → Finish hunt** to record a healthy run.

| Action | Keyboard and mouse | Touch | Controller |
| --- | --- | --- | --- |
| Move | WASD or arrows | Left stick | Left stick |
| Look | Mouse, or right-drag if pointer lock is unavailable | Drag on the right | Right stick |
| Stalk | Ctrl while moving | Light stick input | Light stick input |
| Sprint | Shift | Hold Run | LB or left stick click |
| Attack or fish | Space, E or left click | Hunt | A or Y |
| Pause | P or Escape | Pause icon | Start |

## Sound and graphics

The river grows louder and brighter as you approach. With headphones, turn the camera to hear which side the river is on. **Ambience** controls water and wind. **Effects** controls the bear’s paws, splashes, attack and other cues.

The quality setting limits resolution and shadows. Sustained slow frames reduce rendering resolution and can temporarily disable bloom. The game restores detail gradually once frame times recover. The HUD stays at the browser’s native resolution.

## Scoring

Every **5 m** earns one point. A second meal within **30 seconds** doubles its base value. Further meals in time raise the multiplier up to **×5**. Damage breaks the streak. Travel and variety bonuses are counted separately.

| Map | Food | Points | Map | Food | Points |
| --- | --- | ---: | --- | --- | ---: |
| S | Salmon | 120 | F | Fawn | 150 |
| H | Honey | 180 | D | Deer | 260 |
| R | Rabbit | 170 | E | Elk | 420 |
| C | Coyote | 240 | M | Moose | 650 |

The second through seventh distinct foods add 100 points each. The eighth adds 1,000. Each bonus pays once per run. Meals replenish sprint stamina, with honey giving the largest boost. An exhausted bear needs to recover 34% stamina before sprinting again.

Health starts at 100%. Poison costs 36, a trap costs 44, and a trench fall costs 42–68 depending on speed. Driftwood costs 22 only in water. Eating and resting never regenerate health.

## Run and test

Use Node 22.12+ and pnpm. All game assets load from the app origin. Settings and personal records stay in browser storage, with an in-memory fallback when storage is disabled.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

```sh
pnpm typecheck
pnpm test
pnpm build
pnpm exec playwright install chromium
pnpm smoke
```

The smoke test opens the production build in desktop and mobile Chromium contexts. Set `CHROMIUM_PATH` to use an installed executable. On a software renderer, `SMOKE_DPR=0.4` reduces the drawing buffer while keeping the same CSS viewport.

For a longer simulation, run the following from a POSIX shell.

```sh
TRAVERSE_SECONDS=1800 pnpm exec vitest run tests/traverse.test.ts --reporter=verbose --silent=false
```

The traversal test advances the game at 60 fixed steps per simulated second, updates the scene at 30 Hz and replaces GPU draws and audio with test doubles. The simulated player follows leads, attacks when the marker turns green and steers around obstacles. The test checks actor limits, sustained movement, terrain streaming, score, stamina and access to fresh targets. It does not benchmark browser frame rate.

## Inside the valley

| Source | Role |
| --- | --- |
| [Anatomy](src/game/anatomy.ts), [models](src/game/models.ts) and [wildlife](src/game/wildlife.ts) | Curved cross-sections, articulated joints, guard hairs, antlers, salmon fins and instanced honeycomb |
| [World](src/game/world.ts), [terrain](src/game/terrain.ts) and [alpine materials](src/game/alpine.ts) | A moving 5×5 window of 80 m tiles, local collision cells, vegetation, seasonal snow, mountain panorama and river reflections |
| [Player](src/game/player.ts), [food](src/game/food.ts) and [strike](src/game/strike.ts) | Movement, pursuit, automatic targeting, moving hit detection and attack animation |
| [Rules](src/game/rules.ts) and [configuration](src/game/config.ts) | Scoring, damage, movement limits and chase timing |
| [Interface](src/ui/screens.ts) and [tracking](src/ui/minimap.ts) | Field guide, live cues, settings, run recap and aging sightings |

Wildlife behavior uses compressed gameplay timings. See [hunting notes](docs/hunting-behavior.md) for the assumptions. The animals use code-authored meshes and procedural animation. The scene uses cutout foliage and a distant panorama to keep the browser workload manageable. See [art and credits](docs/art-sourcing.md) for asset origins and limits.
