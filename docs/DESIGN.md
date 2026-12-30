# Design

How Atelier looks and speaks. What it does is in [PRODUCT.md](PRODUCT.md).

The idea is a precise Mac utility with the feel of a fashion lookbook: warm paper, thin lines, one serif voice, and data set in monospace.

## Color

Tokens live in `app/globals.css`, with a light and a dark value each. Use the Tailwind names (`bg-paper`, `text-ink-soft`), not raw hex, so dark mode keeps working. Dark mode follows the system; there is no switch.

| Token                   | Meaning                                                       |
| ----------------------- | ------------------------------------------------------------- |
| `paper`, `paper-raised` | Background, and surfaces on it (panel, input, dialog)         |
| `ink`, `ink-soft`       | Main text and primary button, supporting text                 |
| `muted`                 | Labels, icons at rest, timestamps                             |
| `hairline`              | Every border and divider                                      |
| `signal`                | The current choice, a switch that is on, errors, sold-out dot |
| `in-stock`, `out-stock` | Available, and the faded text of a sold-out size              |
| `price-drop`            | Price alerts and the update notice                            |

Color never carries stock on its own: a sold-out size is also struck through, and the status is written out or in the dot's tooltip.

## Type

- **Fraunces** (`font-display`): app name, product name, large price, headings.
- **Geist** (`font-sans`): sentences, buttons, form labels.
- **Geist Mono** (`font-mono`): sizes, small prices, times, counts and section labels. Section labels are 10–11px, uppercase and widely spaced.

## Shape and layout

- Square corners and 1px `hairline` borders. Only dots and switches are round.
- Depth comes from `paper-raised` and borders. The Settings dialog is the only thing with a shadow.
- Watchlist on the left (fixed 288px), one centered column on the right (up to 672px). The window opens at 1100×800 and must work at 820×600.
- The title bar is hidden, so the top 80px drags the window. Interactive elements get `no-drag`, or clicks there are lost.
- Icons come from `lucide-react`, 12–20px.

## Signature: the size matrix

`StockMatrix` is the part people remember, so keep it recognizable. Each size is a monospace cell: in stock has ink text and a green dot, sold out is faded and struck through, selected is filled with `signal`. Sold-out sizes stay clickable, because tracking them is the point.

## States

- **From the watchlist:** show saved data immediately with a small "Refreshing…" mark, never a blank panel.
- **Sizes not known yet:** pulsing placeholder cells.
- **Unknown:** say "Stock unknown". Don't show another color's photo or sizes in its place.
- **Error:** say what happened next to where it happened, and offer "Try again" when that can help.
- **Motion:** short color transitions, spinners and pulses only.

## Words

- The UI is English. Product names, colors and sizes stay as the store writes them.
- Prices and chart dates use `tr-TR` formatting, through `formatPrice` for prices.
- Short and plain: "In stock", "Sold out", "Add to Watchlist". Use these exact terms everywhere, notifications included.

## Checking a visual change

`scripts/screenshot.cjs` (see the `verify` skill) loads the page without `window.api`, so it shows only the empty state, at 1200×820. For the product panel, watchlist or Settings, look at the running app. Check light, dark and 820×600.
