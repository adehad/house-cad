# Tarim house

A house of two flats designed for the climate of Tarim, Yemen, that you can walk through in a browser. Its design draws on Islamic architecture and is accessible by wheelchair throughout.

**This is a concept model.** An engineer has not checked it.

## Run it

```sh
bun install
bun run dev
```

| Command                | Does                                                              |
| ---------------------- | ----------------------------------------------------------------- |
| `bun run build`        | Writes the static site to `dist/`, including the offline cache    |
| `bun run preview`      | Serves `dist/`                                                    |
| `bun run test`         | Checks the plan: breeze paths, privacy, wheelchair access, stairs |
| `bun run test:browser` | Checks the built site in Chrome, including offline                |

## Change the house

`src/plan.ts` holds the rooms, openings, levels and pillars. Walls, collisions, access checks and the 3D view all follow from it. Furniture is in `src/furniture.ts`.

## Deploy

Pushing to `main` runs `.github/workflows/pages.yml`, which tests, builds and publishes to GitHub Pages. In the repository settings, set the Pages source to GitHub Actions.
