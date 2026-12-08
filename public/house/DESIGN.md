# house-style: the rules

Read this before building or changing any screen in one of Max's apps. It is short on purpose. The tokens are in `house.css` (web) and `HouseTokens.kt` (Android); `reference/index.html` in the house-style repo shows every part in every theme.

The system was taken from Tether, which already worked this way. It exists so a new app starts with its look decided.

## Themes

| Theme | Use it for | Never for |
| --- | --- | --- |
| `dark` | The default for every app. | |
| `paper` | Light mode. Shown when the system asks for light, or when the user picks it. | |
| `jarvis` | Screens you look at in the house: wall tablet, Homepage, voice UI. | Apps with forms or tables to work in. Anything public. |

An app ships `dark` and `paper` together. With no `data-theme` set, `house.css` picks between them from the system setting. `jarvis` is opt-in: set `data-theme="jarvis"`.

## Rules

1. **Use tokens only.** No colour, font, size, radius or spacing that is not a token. If you need a new one, add it to `tokens.json` in the house-style repo first.
2. **The number is the hero.** The largest thing on a screen is the number that answers the user's question (a price, a weight). Put it in the mono face.
3. **Mono carries identity.** The app title, small capital labels, and every number and unit use `--font-mono`. Everything you read as a sentence uses `--font-sans`.
4. **One accent moment per screen.** `--accent` is for the primary action, focus, and the field being edited. It is not decoration.
5. **One highlight per screen.** `--highlight` marks the single result worth noticing: the best value, progress made, a logged set.
6. **Status colours mean state.** `--status-good`, `-warn`, `-bad`, `-idle` show the state of something (synced, running, failed). Always with words or an icon beside them, never colour alone.
7. **Rows, not cards.** A list is rows divided by hairlines (`--surface-3`). A panel (`--surface-2`, `--radius-panel`) is for the one summary at the top. Do not nest panels.
8. **Small corners.** Controls use `--radius-control` (6px), panels `--radius-panel` (12px). No pill buttons. Round is for status dots only.
9. **Touch sizes on phones.** Anything tappable is at least `--size-tap-min` (44px). The primary action is `--size-action` tall, full width, at the bottom of the screen. Desktop tools set `data-density="compact"`.
10. **Space on the 4px scale.** Use `--space-*`. Screen edges are `--space-5` on phones.
11. **The title has a cursor.** The app title is in the mono face followed by a small `--accent` block. It is the family's one shared mark.
12. **Plain words.** Sentence case. Say what a button does ("Add item", "Log set 2"). Always show the unit beside a number.

## Colour roles

| Token | What it is for |
| --- | --- |
| `--surface-1` | The screen background. |
| `--surface-2` | Panels and fields. |
| `--surface-3` | Hairlines, bar tracks, hover. |
| `--surface-4` | Pressed or selected. |
| `--border` | The edge of a control or panel. |
| `--text-primary`, `--text-secondary`, `--text-muted` | Text, from most to least important. All three meet 4.5:1 on `surface-1` and `surface-2`. |
| `--accent`, `--on-accent` | Primary action and focus; text on top of it. |
| `--highlight`, `--on-highlight` | The one result worth noticing; text on top of it. |
| `--status-*` | State. At least 3:1 on both surfaces. |
| `--neutral-fill` | Bars and data marks that are not the highlight. |

## Jarvis extras

`jarvis` is the same parts with a layer on top: square corners with two corner brackets on panels, capitals with wide spacing for the title and buttons, a glow (`--glow`) on numbers and bars, gold as the highlight. Scan lines and rotating rings belong to full-screen displays only. The layer is at the end of `recipes.css`. The theme also has extra colours that only the HUD uses: its glass and glow shades, and the red set for the lockdown state (`--lockdown-*`). Any colour in a Jarvis file must be one of the theme's; `python3 build.py lint --theme jarvis <file>` checks.

## Icons

An app's icon is the dark surface, the app's initials (one or two letters) in the bold mono face, and the accent cursor block after them. `python3 build.py icon PP <dir>` writes it: `icon.svg` (rounded, for favicons and the web manifest), `icon-maskable.svg` (full bleed, for maskable and Apple icons) and `icon-foreground.svg` (no background, for an Android adaptive icon over `surface-1`). It is the same idea as VoidCode's mark, a prompt and a cursor in a dark panel.

## Not allowed

- Gradients, drop-shadowed cards, pill buttons, emoji as icons.
- A system font stack as the main face.
- A new hue for one app. An app is told apart by its name and icon, not its colours.
- Product sites (tethercli.app, voidcodevr.com) are marketing and keep their own gradients. This file covers apps.

## Using it in an app

- **Web:** from the house-style repo run `python3 build.py vendor <app>/public/house`. Link `house/fonts.css`, then `house/house.css`, then your own stylesheet. Your stylesheet uses `var(--…)` only. Check with `python3 build.py lint <your css>`.
- **Android (Compose):** copy `dist/HouseTokens.kt`, change the package line, and map it onto a Material 3 `ColorScheme` once (background = `surface1`, surface = `surface2`, primary = `accent`, onPrimary = `onAccent`, outline = `border`). Tether Go's `ui/theme/Theme.kt` is the pattern. Bundle IBM Plex Sans and JetBrains Mono.
- **Say so in the app:** its `AGENTS.md` names the house-style version it uses and points here.

## Changing the system

Edit `tokens.json`, run `python3 build.py build`, look at `reference/index.html`, bump the version, and note it in `CHANGELOG.md`. `build.py check` fails if a theme drops below the contrast minimums. A new role or a new theme is a decision: record it in a homelab-ops ADR.
