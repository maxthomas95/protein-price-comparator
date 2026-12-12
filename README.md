# Protein Price Comparator

Compare foods and powders by cost per gram of protein or per serving. Set your own protein target or use the default of 30 g.

I wanted a quick way to line up chicken, yogurt, tuna and powders side by side. I kept doing the math on my phone in the store.

<picture>
  <source media="(max-width: 600px)" srcset="docs/images/quality-phone.png">
  <img alt="Four example foods compared at 30 g of protein. Chicken breast costs the least at $0.53 per serving." src="docs/images/cost-desktop.png">
</picture>

Choose **Load examples** to try it. The [desktop view](docs/images/cost-desktop.png) shows chicken breast at **$0.53** per 30 g of protein and whey isolate at **$0.68**. In the [phone view](docs/images/quality-phone.png), sorting by quality puts whey first at 9/10. Chicken still wins on price.

## Features

- **Two ways to enter price:** package price and size ($39.99 for 5 lb), or price per weight ($2.49 / lb).
- **Two ways to enter protein:** per serving straight from the label (25 g in a 32 g scoop), or per 100 g.
- **Instant comparison** shows the cost per target serving and per gram. With two or more valid prices, the summary highlights the cheapest match and the bars compare the rest. A label of “1.8×” means 1.8 times the lowest cost.
- **Same data on every device:** the server holds the list; phone and desktop stay in sync.
- **Works offline:** the last copy shows without a connection, and edits made offline are sent when you're back.
- Search, favorites, sort, quality 0–10 and notes. Duplicate an item, delete with undo.
- Dark and light themes from the shared house-style design system (`public/house`). Installable as an app on a phone's home screen.
- Export and import as JSON.

## How it works

One small Node server (no npm dependencies) serves the page from `public/` and a JSON API, and keeps the data in a single file, `$DATA_DIR/state.json`.

- Each item is saved on its own (`PUT /api/items/:id`, `DELETE /api/items/:id`), stamped with the time it was edited. The server keeps the newest version, so a phone that was offline can't overwrite a newer edit made on the desktop, and a delete can't be undone by an old edit arriving late.
- The browser keeps the last server copy and a queue of unsent changes in `localStorage`. Open tabs re-check the server when you return to them and every 30 seconds while visible.
- There is no login. Run it on a private network or behind something that handles access.

| Endpoint | Purpose |
| --- | --- |
| `GET /api/health` | Health check |
| `GET /api/state` | All items and settings |
| `PUT /api/items/:id` | Create or update one item |
| `DELETE /api/items/:id?deletedAt=<ms>` | Delete one item |
| `PUT /api/settings` | Currency symbol and target grams |
| `POST /api/import` | Add items (`{"items": [...]}`), never replacing existing ones |
| `GET /api/export` | Download everything as JSON |

## Run it

Docker:

```sh
docker compose up --build
# http://localhost:8080
```

Node 22 or newer, no install step:

```sh
npm run dev      # http://localhost:8080, data in ./data
npm test
```

| Variable | Default | |
| --- | --- | --- |
| `PORT` | `8080` | Listen port |
| `DATA_DIR` | `/data` | Where `state.json` lives |

Back up `state.json` (or use Export). If the file is unreadable the server refuses to start rather than starting empty and overwriting it.

## Project layout

```
server/server.js   HTTP server: static files, API, security headers
server/store.js    validation, last-write-wins merge, atomic file writes
public/            the app (plain HTML, CSS and JS modules, no build step)
  js/calc.js       unit conversion and cost math (shared with the tests)
  js/sync.js       server sync, offline queue, old-version import
  js/app.js        rendering and interaction
test/              node --test suites for the math and the API
```

## Upgrading from 0.1

Version 0.1 saved items in the browser only. The first time 1.0 is opened in a browser that still holds 0.1 data, it offers to import those items into the server (the untouched demo rows are skipped). The old data is left in place.

## Changelog

See [changelog.md](changelog.md). Versions follow [Semantic Versioning](https://semver.org).
