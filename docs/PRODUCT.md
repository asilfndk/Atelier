# Product

What Atelier does and the behavior it promises. How it looks is in [DESIGN.md](DESIGN.md); how it is built is in the [README](../README.md#architecture).

## What it is for

Someone who shops on Turkish online stores wants a sold-out size back, or a lower price, without checking the page every day. They paste a product link, pick a color and size, and Atelier watches it from the macOS menu bar.

- **Local:** the watchlist, history and settings live in SQLite on the user's Mac. No server, account or telemetry.
- **Quiet:** no Dock icon. Closing the window hides it; checks go on until the user quits.
- **Trustworthy alerts:** a missed check is better than a false alert. When a page can't be read, the last known state stays.

## Checking a link

- A link from a supported store shows name, price, photo, colors and per-size stock. Any other link shows an error, never a made-up product.
- Each color has its own link, photo, sizes and price. A color that can't be loaded, or has no link of its own, can't be tracked; the UI says why.
- A size may have its own price (Sephora volumes). That price is then the one shown and tracked.

## Watchlist

- One entry is a link plus an optional size and an optional color. The same combination is never added twice; another size or color of the same product is a separate entry.
- Sold-out sizes can be tracked. That is the main use.
- Opening an entry shows the last known state at once and refreshes it in the background. If the refresh fails, the last known state stays on screen.
- An entry needs at least one alert (stock or price) when it is added. Both are on by default and can be changed later.

## Background checks

- Every entry is checked on the chosen interval (1, 5, 15 or 30 minutes, or 1 hour; default 15 minutes), and also on launch, on wake from sleep, after an interval change and on "Check now".
- Only one round runs at a time; a request during a round joins it.
- One failing product never stops the rest of the round.

## Alerts

An alert needs both the global switch in Settings and the entry's own switch. Clicking it opens the product in Atelier.

**Back in stock**

- Sent once, when the tracked size (or the product, if no size is set) goes from sold out to in stock.
- A size missing from a non-empty size list counts as sold out, because some stores drop sold-out sizes.
- An empty size list is a reading error: the last state stays.

**Price drop**

- Sent when the price goes below the lowest price seen since tracking began. A price that rises and then falls to a level still above that lowest price sends nothing, by design.
- A fall below half of the lowest price is held until the next check confirms it, because it is often a reading error.
- A missing, zero or negative price is ignored and never replaces the last good one.

## Price history

- A point is stored only when price or stock changes, up to 500 per entry.
- The chart appears for watchlist entries with at least two points.
- Removing an entry deletes its history.

## Updates

- Atelier looks for updates on launch and every 24 hours, unless this is turned off in Settings.
- Nothing installs until the user asks. Each download is verified by checksum first.

## Changing this file

Change it in the same commit as the behavior. If it and the code disagree, find out which one is right before changing either.
