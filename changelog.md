# Changelog

All notable changes to this project are documented here. The format is based on [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/) and the project follows [Semantic Versioning 2.0.0](https://semver.org/spec/v2.0.0.html).

## Unreleased

## 1.1.2 — 2026-12-12

### Changed
- The comparison opens with the cost for your protein target, the item name and a small grocery illustration. Long names wrap in the list.
- Sorting by quality shows ratings on phones. Unrated items and zero ratings are distinct.
- The editor keeps Save within reach on small screens and shows a starting hint for a new item.

### Fixed
- A single usable price no longer gets a “Best” label or a comparison bar.
- The table fits at tablet widths. Edit buttons include the visible brand and store in their accessible names.

## 1.1.1 — 2026-12-07

### Changed
- New app icon in the house style: the initials and the cursor block on the dark surface, replacing the green one. An installed copy picks it up when the phone next refreshes the app, or after removing and adding it again.
- house-style copy updated to 0.2.0 (no change to this app's look).

## 1.1.0 — 2026-12-07

### Changed
- New look from the shared house-style design system (version 0.1.0, copied into `public/house`): the `dark` theme by default and `paper` as the light theme. Fonts are IBM Plex Sans and JetBrains Mono, served by the app.
- The list is rows divided by lines instead of separate cards, with the comparison bar across the full row. Prices and other numbers use the mono face.
- On phones, "Add item" is a full-width bar at the bottom instead of a round floating button, and "Save" in the editor is full width.
- Green now only marks the best value and the synced state. A favourite is a filled star rather than a gold one.

### Fixed
- The best-value panel no longer touches the top bar.
- Tapping an item on a phone no longer leaves its name highlighted.

### Removed
- The app's own colour palette, the trophy icon, and the icon beside the title.

## 1.0.0 — 2026-11-18

### Added
- Server-backed data shared by every device: per-item saves with newest-edit-wins, delete tombstones, and an offline queue that sends changes when the connection returns.
- Redesigned, mobile-first interface: cards on phones and a table on desktop, a best-value card, comparison bars and "×" against the cheapest, bottom-sheet editor with a live preview, light and dark themes.
- Installable web app (manifest, icons, service worker for offline start).
- Delete with undo, duplicate from the editor, store suggestions, comma decimals ("1,18").
- Settings: export and import JSON, load example items.
- One-time import of items saved in the browser by version 0.1.
- Tests for the cost math and the API (`npm test`).

### Changed
- One container: a dependency-free Node 26 server serves the page and the API, replacing nginx plus Express. Runs as a non-root user with a health check.
- Cost per serving shows 2 decimals, cost per gram 3.
- Unit conversion uses the exact definitions of lb and oz.
- Example items are added only on request; an empty list stays empty.

### Fixed
- Deleting every item no longer brings the demo items back.
- Edits made after a failed save are no longer lost, and a pending save is no longer dropped when the tab closes.
- Two devices no longer overwrite each other's changes.
- Browsers no longer keep old CSS and JavaScript for a week after an update.
- Protein amounts heavier than the food itself are rejected.
- Cancelling a duplicate no longer leaves a copy behind.
- The server no longer serves its own source files, accepts cross-site writes, or overwrites an unreadable data file.

### Removed
- nginx, Express and CORS; the `reference/` copy of the old website and the `cline/` planning prompt (both remain in Git history).

## 0.1.0 — 2025-09-22

### Added
- Static site UI with LocalStorage persistence, an optional Node API (Express + CORS) with file persistence under `/data`, Dockerfiles, Compose and an nginx reverse proxy.
