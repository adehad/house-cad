# Tarim house

A house of two flats designed for the climate of Tarim, Yemen, that you can walk through in a browser. Its design draws on Islamic architecture and is accessible by wheelchair throughout.

**This is a concept model.** An engineer has not checked it.

## Run it

```sh
bun install
bun run dev
```

| Command                | Does                                                               |
| ---------------------- | ------------------------------------------------------------------ |
| `bun run build`        | Writes the static site to `dist/`, including the offline cache     |
| `bun run preview`      | Serves `dist/`                                                     |
| `bun run test`         | Checks the plan, and the heat and air model against textbook cases |
| `bun run test:browser` | Checks the built site in Chrome, including offline                 |

## Change the house

`src/plan.ts` holds the rooms, openings, levels and pillars. Walls, collisions, access checks and the 3D view all follow from it. Furniture is in `src/furniture.ts`, and ceiling fans and lights are in `src/fittings.ts`. Foot lights and blinds place themselves from the walls and windows, by the rules in `src/fittings.ts` and `src/blinds.ts`.

Trees, plants, vehicles and bathroom fittings are models in `src/models/`. All are CC0, and `src/models/SOURCES.md` records where each came from.

## Heat and air

The **Heat** button colours each room by its air temperature and shows air moving through openings. The model reads the same plan, so it follows any layout change.

| To change                                 | Edit                                                      |
| ----------------------------------------- | --------------------------------------------------------- |
| People, cooking and equipment             | `src/thermal/heat.ts`, or the watts in the panel          |
| Wall, floor and roof layers               | `LAYERS` in `src/thermal/building.ts`                     |
| Shutters, sun, AC limits and other values | The constants at the top of `src/thermal/simulate.ts`     |
| Weather stations                          | `STATIONS` in `scripts/weather.py`, then run it with `uv` |

Each room has one air temperature, over an average day of the season that repeats until it settles. The model cannot show a hot layer under a ceiling, and it leaves out humidity and evaporation from plants and water.

Weather is averaged from the typical-year files at [Climate.OneBuilding.org](https://climate.onebuilding.org), for Seiyun in the same valley as Tarim, with Thumrait and Sharurah to compare.

## Deploy

Pushing to `main` runs `.github/workflows/pages.yml`, which tests, builds and publishes to GitHub Pages. In the repository settings, set the Pages source to GitHub Actions.
