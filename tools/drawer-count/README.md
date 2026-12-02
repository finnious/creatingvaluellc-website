# Drawer Count

A phone-first cash drawer counter for the start and end of a shift. Static page — no login, no ads, no backend. Works offline after the first load and can be added to a phone's home screen.

Served on the Creating Value site at [/tools/drawer-count/](https://www.creatingvaluellc.com/tools/drawer-count/). Styles, scripts, and icons stay in this folder so they do not collide with the site root `styles.css`.

## Use it

Open the page on a phone. Count bills and coins with the + and − buttons, or tap a count to type. The total stays pinned at the bottom. Switch between Start of Shift and End of Shift; each tab keeps its own count. Tap Done for a summary you can copy or text to a manager.

Optional: show rolled coins (standard U.S. rolls, including halves and dollar coins) and less-common denominations ($2 bills, 50¢, $1 coins).

## Run locally

From the website repo root, so asset paths under `/tools/drawer-count/` resolve:

```bash
python3 -m http.server 4173
# then open http://127.0.0.1:4173/tools/drawer-count/
```

Or from this directory: `npm start` (serves the repo root on port 4173).

```bash
npm test
```

Counts, the starting bank, and the last 20 summaries are stored only in this browser's localStorage.
