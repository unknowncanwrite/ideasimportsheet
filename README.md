# IDEAS Import Deck

Seven ways to read one container-import spreadsheet.

The source is the **MAIN SHEET** tab of a shared Google Sheet: 134 containers running
Dec 2025 → Oct 2026, ~$1.24M of declared value and 4.6M lb of goods, moved by 7 shipping
lines, 4 forwarders and 4 clearing agents.

Open `index.html` in any browser. No build step, no dependencies, no server required.

```bash
# or serve it, if you prefer
python3 -m http.server 8000
```

---

## The seven views

| # | View | What it answers |
|---|------|-----------------|
| 1 | **Command Deck** | How much is in the pipeline, what lands next, is value trending up? |
| 2 | **Voyage Flow** | Gantt of every container from ETA to clearance + port-dwell distribution |
| 3 | **Colour Wall** | The catalogue drawn as actual colour swatches, sized by money |
| 4 | **Partners** | Carrier scorecard, speed-vs-price scatter, forwarder × carrier matrix |
| 5 | **Money Map** | Price-per-pound distribution, spend by month/family, price spreads |
| 6 | **Audit Radar** | Rows that need a human: gaps, duplicates, impossible dates |
| 7 | **Data Grid** | The whole sheet — searchable, sortable, exportable to CSV/JSON |

Press **1–7** to jump between views, **/** to search, **Esc** to close the detail drawer.
Clicking almost anything — a bar, a colour tile, a table row — filters every other view.

---

## Three ideas worth calling out

**The colour wall.** Nearly every product in the sheet is a colour name (Ash Blue, Coral
Peach, Phantom Black). Rather than showing them as text in a dropdown, the app maps each
one to its real shade and renders the catalogue as a palette, so "where is my money?"
becomes something you can see at a glance.

**Voyage bars.** ETA and import date are two columns in the sheet. Together they're a
duration — so each container becomes a bar spanning the wait, coloured by product, with
today marked. Long bars are stuck boxes.

**The date detective.** The sheet mixes real dates with text dates, so `07-03-2026` is
either 7 March or 3 July. `resolveDateColumn()` reads the whole column, locks in the
unambiguous values first, then picks the reading for each ambiguous one that keeps your
chronological order intact — and flags every row where it had to make that call, so you
can fix them at source.

---

## Live data

The app ships with an offline snapshot so it always works. On load it also tries a JSONP
call to the Google Visualisation API for the same sheet; if that succeeds the badge in the
sidebar flips from amber **Snapshot** to green **Live** and the numbers refresh. Hit
**⟳ Sync** to retry on demand.

Live sync needs the sheet to stay link-shared ("Anyone with the link → Viewer"). If it's
private or offline, the bundled snapshot is used and nothing breaks.

To re-capture the snapshot after big changes, update `data/main-sheet.md` and run:

```bash
node scripts/build-data.mjs      # regenerates assets/js/data.js + data/shipments.csv
```

---

## Layout

```
index.html              app shell
assets/css/app.css      control-room theme
assets/js/data.js       generated snapshot (do not edit by hand)
assets/js/lib.js        data layer: parsing, dates, status, flags, rollups
assets/js/charts.js     dependency-free SVG chart kit
assets/js/app.js        views, filters, drawer, exports
data/main-sheet.md      captured source grid
data/shipments.csv      clean CSV of the same
scripts/build-data.mjs  snapshot -> data.js + csv
scripts/verify.mjs      dataset profile + assertions
scripts/smoke.mjs       boots the app in jsdom, exercises all 7 views
```

## Checks

```bash
node scripts/verify.mjs              # profile the data, assert invariants
npm install --no-save jsdom
node scripts/smoke.mjs               # render every view, click through the UI
```

`verify.mjs` runs the browser data layer under Node, so the totals printed in the terminal
are the same ones the app renders.

---

## Notes on the data

Derived fields the app adds on top of the sheet:

- **Status** — the sheet's colour legend (green = received, red = at port, yellow = near
  port, plain = in transit) isn't exposed by the CSV API, so it's rebuilt from the dates.
- **Dwell** — days between ETA and import date.
- **Amount** — when the invoice amount is blank but weight and unit price exist, it's
  computed and marked *computed* in the detail drawer.
- **Family** — product with the grade suffix stripped, so `Grey (A) Pre` and `Grey (B) Pre`
  roll up into `Grey`.

Nothing is written back to the sheet; the app is read-only.
