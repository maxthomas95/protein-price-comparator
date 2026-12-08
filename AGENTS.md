# Working on the Protein Price Comparator

- **Look:** this app follows house-style, copied into `public/house` (`public/house/VERSION` says which version). Read `public/house/DESIGN.md` before changing any screen.
- `public/css/styles.css` uses tokens only (`var(--…)`): no colour, font, size or radius of its own. Check from the house-style repo with `python3 build.py lint <this repo>/public/css/styles.css`.
- Do not edit `public/house`. To update it, run `python3 build.py vendor <this repo>/public/house` in the house-style repo and review the diff.
- The stored theme choice is `light` or `dark`; `light` shows the `paper` theme.
- New files the page loads go in the `SHELL` list in `public/sw.js`, with the cache name bumped.
- The icons in `public/icons` come from `python3 build.py icon PP <dir>` in the house-style repo; the PNGs are that SVG drawn at 192, 512 and 180 px.
- No npm dependencies. `npm test` must pass.
- Release: see `changelog.md`, then the update steps in the homelab's PPC service page.
