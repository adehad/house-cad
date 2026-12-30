# Tarim house

A house of two flats designed for the climate of Tarim, Yemen, that you can walk through in a browser. Its design draws on Islamic architecture and is accessible by wheelchair throughout.

**This is a concept model.** An engineer has not checked it.

## Run it

```sh
bun install
bun run dev
```

| Command                | Does                                                                  |
| ---------------------- | --------------------------------------------------------------------- |
| `bun run build`        | Writes the static site to `dist/`, including the offline cache        |
| `bun run bake`         | Makes the light the site opens with. Needs Chrome and a graphics chip |
| `bun run preview`      | Serves `dist/`                                                        |
| `bun run test`         | Checks the plan, and the heat and air model against textbook cases    |
| `bun run test:browser` | Checks the built site in Chrome, including offline                    |

## Change the house

`src/plan.ts` holds the rooms, openings, levels and pillars. Walls, collisions, access checks and the 3D view all follow from it. Furniture is in `src/furniture.ts`, and ceiling fans and lights are in `src/fittings.ts`. Foot lights and blinds place themselves from the walls and windows, by the rules in `src/fittings.ts` and `src/blinds.ts`.

Some parts depend on which side faces the road, so they are worked out rather than drawn:

| Part                                         | Rule                                                       | File                 |
| -------------------------------------------- | ---------------------------------------------------------- | -------------------- |
| Balconies                                    | On the road and rear sides, where a room has a door to one | `src/outside.ts`     |
| Ledges with leaning slats                    | On every other side, with slats in front of the neighbours | `src/outside.ts`     |
| Side passages, one for men and one for women | From each entrance to the road                             | `src/outside.ts`     |
| Solar panels, slats and the wind catcher     | Over the whole roof, sloping in to two gutters             | `src/render/roof.ts` |

After any change to the house or how it is drawn, run `bun run bake` and commit `src/opening.light`. The site opens with this finished light, so phones don't have to work it out. A unit test fails if you forget. Any other hour, season, road side or blinds are worked out in the browser.

Trees, plants, vehicles and bathroom fittings are models in `src/models/`. All are CC0, and `src/models/SOURCES.md` records where each came from.

## Check the speed on a phone

Add `?stats` to the address to see the frame rate, the longest pause, the time to the first picture and the resolution. Touch screens leave out corner shading. Any device that draws slowly drops its resolution by itself.

## Heat and air

The **Heat** button colours each room by its air temperature and shows air moving through openings. The model reads the same plan, so it follows any layout change.

| To change                                 | Edit                                                      |
| ----------------------------------------- | --------------------------------------------------------- |
| People, cooking and equipment             | `src/thermal/heat.ts`, or the watts in the panel          |
| Wall, floor and roof layers               | `LAYERS` in `src/thermal/building.ts`                     |
| Shutters, sun, AC limits and other values | The constants at the top of `src/thermal/simulate.ts`     |
| Size and number of clay tubes             | `CLAY_BANKS` in `src/plan.ts`                             |
| How well wet clay cools                   | The constants at the top of `src/thermal/clay.ts`         |
| Weather stations                          | `STATIONS` in `scripts/weather.py`, then run it with `uv` |

Each room has one air temperature, over an average day of the season that repeats until it settles. The model cannot show a hot layer under a ceiling, and it leaves out evaporation from plants and pools.

The lantern on the roof catches wind for both gardens and draws it past clay tubes that a tap keeps wet. The model works out how far that cools the air, the water it takes and how the extra damp changes how warm a room feels. No test rig or wind tunnel backs these figures.

Weather is averaged from the typical-year files at [Climate.OneBuilding.org](https://climate.onebuilding.org), for Seiyun in the same valley as Tarim, with Thumrait and Sharurah to compare.

## Tours

The **Tours** button plays guided rides through the house. Each can be paused, stepped through or left at any time, and is a set of still views for people who ask for less motion.

| Tour                     | File in `src/tours` | What it follows                                           |
| ------------------------ | ------------------- | --------------------------------------------------------- |
| A day in the garden      | `day.ts`            | Blinds, daylight and lamps from morning to night          |
| Two ways in              | `arrivals.ts`       | A guest and the family, each from the street to a seat    |
| Street to roof on wheels | `wheels.ts`         | A wheelchair user's way to a bedroom and the roof         |
| Follow the daylight      | `daylight.ts`       | Light through the lantern and high windows into a bedroom |
| A raindrop's journey     | `rain.ts`           | Water from the solar roof to the tanks and the clay       |
| Ride the air             | `air.ts`            | Wind down the lantern and through a garden                |

Paths come from `src/plan.ts`, so they follow changes to the plan. Walking routes are searched for among the same floors and obstacles that stop a visitor. The figures for air come from the heat model. Each tour's `note` says which parts are only illustrative.

To add a tour, write a function that returns a `Tour`, list it in `src/tours/index.ts` and give it a button in `index.html`.

## Deploy

Pushing to `main` runs `.github/workflows/pages.yml`, which tests, builds and publishes to GitHub Pages. In the repository settings, set the Pages source to GitHub Actions.
