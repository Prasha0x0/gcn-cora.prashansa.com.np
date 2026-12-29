# Citation atlas site

Use Node 26 and install the locked packages with `npm ci`. Install Chromium with `npx playwright install --with-deps chromium`.

## Scene contract

Export `createScene(canvas, data)` from `src/scene/scene.ts`. An optional async `loadData()` supplies its second argument. The factory may return a promise. Return `seek(seconds)`, `resize(width, height)` in CSS pixels and `dispose()`. Optional methods are `setTheme(dark)` and `setQuality({pixelRatio, detail})`, where detail ranges from 0 to 1. Draw synchronously during seek. Derive positions from time alone, keep the timeline independent of three.js and leave animation scheduling to the player. The capture API is available after the first draw at `/?film=0`. Await `window.__film.seek(seconds)` before reading a picture.

A layer over the canvas belongs inside `.film-art` and must update from `seek` too. Set `film.capture` to use a different capture selector.

The optional `film.focus` is `right` by default or `center`. A scene can read the unitless CSS properties `--film-free-x`, `--film-free-y` and `--film-free-width` from its canvas. They describe the subject centre from the top left and the available width as fractions of the viewport.

## Page pieces

Each site brings its own layout, palette and motif.

- `Band` puts a full-width figure above a numbered museum label.
- `Split` pairs text with a picture up to 1180 px wide and accepts `reverse`.
- `Aside` places a note beside its paragraph and below it on phones.
- `Wide` gives a chart or table more room than the reading column.
- `Lead` opens a section with a large sentence or number and an optional source.

## Build dependency advisories

The full and production-only npm audits each report five affected packages through Astro 7.5.4. The static site ships HTML, CSS, fonts, images and browser modules. Astro runs its SVG optimizer during the build.

- `astro` remains on the required major version 7. The advisory comes through its build-time SVG optimizer and does not reach visitors.
- `svgo` remains at 4.1.0, the latest compatible release. Its selector dependencies run only during the build.
- `css-select` remains at 6.0.0 because SVGO requires major 6. Its selector matching runs only during the build.
- `css-what` remains at 7.0.0 because SVGO and css-select require major 7. Its parser runs only during the build.
- `domutils` remains at 3.2.2 because css-select requires major 3. Its tree operations run only during the build.

## Commands

| Command | Purpose |
| --- | --- |
| `npm run setup` / `npm run setup -- --check` | Generate static configuration or check for drift |
| `npm run dev` / `npm run preview` | Develop or serve the built site locally |
| `npm run check` / `npm test` | Type checking and tests |
| `npm run build` / `npm run verify` | Build publications or run all release checks |
| `npm run pdf` / `npm run fonts` / `npm run check-links` | Regenerate or inspect a built site |
| `npm run stills` | Build the scene and capture chapter, poster and social images |
| `npm run sheet` | Write the film and page contact sheets under reports. Use `node scripts/shoot.mjs --compact` for 320 px and 1280 × 600 |
| `npm run card -- --out DIR` | Capture the poster and two silent loops |
| `npm run audit -- --route=/ --preset=mobile` | Check a configured route with desktop or mobile settings |
| `npm run audit -- --route=/ --preset=desktop --only=lighthouse` | Measure an indexable page |
| `node scripts/deploy.mjs [--first] [--dry-run]` / `npm run deploy` | Release from a staged folder using Wrangler on PATH |
| `node scripts/deploy.mjs --check` | Verify the live release against dist/build.json |
