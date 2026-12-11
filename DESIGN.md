---
name: Orar AAT
description: Weekly therapy timetable that looks and reads like the coordinator's own Excel sheet.
colors:
  sheet-bg: "#ffffff"
  sheet-ink: "#000000"
  day-head: "#9bbb59"
  hours-col: "#fff2cc"
  totals: "#13f192"
  name-col: "#e06666"
  name-col-alt: "#ea9999"
  block: "#ff0000"
  block-ink: "#000000"
  pause-ink: "#404040"
  kept: "#ffffff"
  moved: "#f6b26b"
  moved-line: "#b45f06"
  moved-ghost: "#fce5cd"
  uncovered: "#f4cccc"
  uncovered-line: "#cc0000"
  uncovered-ink: "#660000"
  over-cap-ink: "#990000"
  ink: "#000000"
  ink-soft: "#3b3b3b"
  ink-muted: "#595959"
  chrome: "#f3f3f3"
  chrome-line: "#d9d9d9"
  control-line: "#8c8c8c"
  hover: "#e8e8e8"
  pressed: "#d9d9d9"
  accent: "#38761d"
  accent-hover: "#274e13"
  accent-pressed: "#1c3a0e"
  accent-ink: "#ffffff"
  link: "#1155cc"
  selection: "#d9ead3"
  focus-ring: "#000000"
  focus-halo: "#ffffff"
  grid-line: "#c8c8c8"
  grid-line-strong: "#262626"
typography:
  cell:
    fontFamily: "Times New Roman, Tinos, Liberation Serif, Times, serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: "calc(1.375rem - 1px)"
  ui:
    fontFamily: "Calibri, Carlito, Segoe UI, Arial, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 400
    lineHeight: 1.4
  small:
    fontFamily: "Calibri, Carlito, Segoe UI, Arial, sans-serif"
    fontSize: "0.8125rem"
  title:
    fontFamily: "Calibri, Carlito, Segoe UI, Arial, sans-serif"
    fontSize: "1.125rem"
    fontWeight: 700
rounded:
  sm: "2px"
spacing:
  "1": "0.25rem"
  "2": "0.5rem"
  "3": "0.75rem"
  "4": "1rem"
  row-h: "1.375rem"
  col-name: "8.5rem"
  col-time: "3.25rem"
  col-hours: "2.75rem"
  col-session: "11rem"
  toolbar-h: "3rem"
components:
  button:
    backgroundColor: "{colors.sheet-bg}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
    height: "2rem"
    padding: "0 0.75rem"
  button-hover:
    backgroundColor: "{colors.hover}"
  button-primary:
    backgroundColor: "{colors.accent}"
    textColor: "{colors.accent-ink}"
    rounded: "{rounded.sm}"
  button-primary-hover:
    backgroundColor: "{colors.accent-hover}"
  day-header:
    backgroundColor: "{colors.day-head}"
    textColor: "{colors.sheet-ink}"
    typography: "{typography.cell}"
  totals-row:
    backgroundColor: "{colors.totals}"
    textColor: "{colors.sheet-ink}"
  session-moved:
    backgroundColor: "{colors.moved}"
    textColor: "{colors.sheet-ink}"
  uncovered-panel:
    backgroundColor: "{colors.uncovered}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
---

# Design System: Orar AAT

All styles live in `src/ui/theme.css`. Import it once at the app root. Every value below is a CSS custom property on `:root` (`--sheet-bg`, `--row-h`, ...); use the variables, never the raw hex.

## Overview

The app is the coordinator's existing timetable, made interactive. The reference is the "Demo 10 copii" sheet in `docs/Date Demo Hackaton AAT.xlsx`: olive day headers, a narrow yellow hours column beside each wide session column, a bright green totals row on top of each therapist block, a pink name column, red cells for blocked time and Times New Roman text. If the coordinator cannot recognise their sheet at a glance, the design is wrong.

Mode is Operate. Light only: the coordinator plans at a desk in an office during the day, same as in Excel. No decoration, no cards, no shadows beyond a pressed button. Brand lives in the sheet's own colours.

## Colors

Restrained, with the sheet's fills as the only colour. New colours come from the same Google Sheets palette the original file uses.

- **Sheet fills** (from the workbook): `--day-head` olive for day headers, `--hours-col` light yellow for hours columns, `--totals` green for the totals row, `--name-col` / `--name-col-alt` pinks for the name column (alternating per therapist block), `--block` pure red for blocked time.
- **Proposal status**: kept is `--kept` (plain white, nothing to look at). Moved is `--moved` amber with a `--moved-line` border; its original slot is `--moved-ghost`, dashed and faint. Uncovered is `--uncovered` pale red with `--uncovered-line` and `--uncovered-ink` text.
- **Over the cap**: `--over-cap-ink` dark red. The sheet writes red text on the green totals row, but pure red there fails contrast (2.7:1), so this darker red (6:1) replaces it.
- **Chrome**: `--chrome` light gray for the toolbar and time gutter, `--chrome-line` for its dividers, `--control-line` for input and button borders (3.4:1 against white).
- **Accent**: `--accent` dark green, only for the primary actions (Generează, Aprobă) and checkboxes.

Every text pair passes WCAG AA; the totals row reaches 14:1 and red cells 5.3:1 with black text.

## Typography

- `--font-sheet` (Times New Roman, with metric-compatible Tinos and Liberation Serif on Linux) at `--text-cell` 1rem, the sheet's own 12pt. Used for everything inside the grid and for session text in the uncovered panel.
- `--font-ui` (Calibri, with Carlito as its metric-compatible fallback) for toolbar, buttons, panels and the time gutter, the way a spreadsheet's chrome differs from its cells.
- Sizes: `--text-title` 1.125rem (h1 only), 1rem (h2), `--text-ui` 0.875rem, `--text-small` 0.8125rem. Bold is the only emphasis; italic means pauză, a moved session's origin, or a ghost.
- Cell text mirrors the sheet's notation: `9.00-10.00 D.B.`, hours as `1,5`.

## Layout

- One grid row is 30 minutes, `--row-h` (22px), from 08:00 to 18:00 starts: 21 rows per therapist.
- Column widths are fixed: `--col-name`, `--col-time`, then five pairs of `--col-hours` + `--col-session`. The table is 80.5rem wide; under that the wrapper scrolls horizontally while the name and time columns stay pinned left, and the header row stays pinned on top.
- `.tt-wrap` is sized `100dvh - --toolbar-h`, so the toolbar plus grid fill the viewport. If the uncovered panel sits beside the grid, it needs about 20rem; below 1600px wide put it above the grid instead.
- Spacing steps: `--space-1`, `--space-2`, `--space-3`, `--space-4` (0.25, 0.5, 0.75, 1rem).

## Elevation & Depth

Flat. Hierarchy comes from fills and lines: thin `--grid-line` between cells, `--grid-line-strong` around the frame, after each session column (so each day pair reads as one unit), under the header and around the totals row. The only shadow is the inset on a pressed toggle button.

## Shapes

Square, like cells. `--radius` (2px) on buttons, inputs and the uncovered panel, nothing else.

## Components

### Base (elements, no class)

`theme.css` sets `box-sizing`, body font and colour, h1 to h3 sizes, link colour, text selection, and borders for `input`, `select` and `textarea`. Checkboxes and radios use the accent. Every focusable element gets a 2px black `:focus-visible` outline; grid cells draw it inset with a white halo so it shows on every fill, including red.

### `.sr-only`

Hides text visually but keeps it for screen readers. Use it to give colour-only states a name, for example `<span class="sr-only">mutată</span>` inside a moved cell, or the label of the empty hours header.

### Toolbar

```html
<header class="toolbar">
  <h1>Orar AAT</h1>
  <div class="toolbar__group">
    <button class="btn">Încarcă Excel</button>
    <button class="btn">Exportă Excel</button>
  </div>
  <div class="toolbar__group">
    <button class="btn" aria-pressed="true">Blocaje</button>
  </div>
  <div class="toolbar__group toolbar__group--end">
    <button class="btn btn--primary">Generează</button>
  </div>
</header>
```

- `.toolbar`: gray bar, at least `--toolbar-h` tall, wraps on narrow screens. An `h1` inside it is the app title.
- `.toolbar__group`: a cluster of related buttons; consecutive groups are separated by a thin divider.
- `.toolbar__group--end`: pushed to the right edge, no divider. Put the primary actions here.
- `.btn`: white, gray border, hover and active tints, at least 32px tall. Toggles use `aria-pressed="true"` (pressed look). Use `disabled` or `aria-disabled="true"` for unavailable actions, and `aria-busy="true"` while a long action runs (progress cursor; also change the label, for example "Se generează…").
- `.btn--primary`: dark green, white bold label. Only for Generează and Aprobă.

### Timetable grid

One `<table>`, one `<tbody>` per therapist. Sessions span rows with `rowspan` (rows = duration / 30 min); the hours cell beside a session gets the same `rowspan`.

```html
<div class="tt-wrap" tabindex="0">
  <table class="tt">
    <thead>
      <tr>
        <th class="tt-corner" scope="col">Terapeut</th>
        <th class="tt-time" scope="col">Ora</th>
        <th class="tt-hours-head" scope="col"><span class="sr-only">Ore luni</span></th>
        <th class="tt-day" scope="col">Luni</th>
        <!-- … same pair for Marți, Miercuri, Joi, Vineri -->
      </tr>
    </thead>
    <tbody class="tt-block">
      <tr class="tt-totals">
        <th class="tt-week" scope="row">14 / 32,5</th>
        <td class="tt-time"></td>
        <td class="tt-total">2,5</td>
        <td class="tt-total-note">din 6,5 h</td>
        <!-- … one pair per day -->
      </tr>
      <tr>
        <th class="tt-name" scope="rowgroup" rowspan="21">
          <div class="tt-name__inner"><span>A.A.</span><span>8 h</span><span>sala 206</span></div>
        </th>
        <th class="tt-time" scope="row">8.00</th>
        <td class="tt-hours"></td>
        <td class="tt-session"></td>
        <!-- … -->
      </tr>
      <tr>
        <th class="tt-time" scope="row">8.30</th>
        <td class="tt-hours" rowspan="2">1</td>
        <td class="tt-session" rowspan="2">8.30-9.30 D.B.</td>
        <!-- … -->
      </tr>
    </tbody>
  </table>
</div>
```

- `.tt-wrap`: the scroll container; it makes the sticky header and columns work. Give it `tabindex="0"` so keyboard users can scroll it.
- `.tt`: the table. Fixed layout, sheet font, tabular numbers.
- `.tt--paint`: add to `.tt` while red cells can be toggled by click or drag. Session cells get the spreadsheet `cell` cursor, no text selection, and a hover frame (red on free cells, black on red cells, to show the toggle).
- `.tt-corner`: header cell over the name column, sticky in both directions.
- `.tt-time`: the 30-minute row header (`8.00`, `8.30`, ...), styled like a spreadsheet's row numbers and pinned left. Also used for the "Ora" header and the empty cell in the totals row.
- `.tt-day`: day header, olive, uppercase (write "Luni", CSS shows LUNI).
- `.tt-hours-head`: the empty yellow header above each hours column. Put an `.sr-only` label in it.
- `.tt-block`: one therapist. Its first row is `.tt-totals`; even blocks get the lighter name pink automatically.
- `.tt-name`: the name column cell spanning all 21 slot rows. `.tt-name__inner` holds the lines (first line bold: the name; then contract, specialty, room) and stays visible while the block scrolls.
- `.tt-totals`: the green totals row. `.tt-week` holds the weekly total against the cap (`14 / 32,5`), under the name column. `.tt-total` holds a day's hours in the hours column; `.tt-total-note` sits in the session column next to it (the cap, for example "din 6,5 h").
- `.tt-total--over`: add to both `.tt-total` and `.tt-total-note` when a day (or `.tt-week` when the week) exceeds the cap: dark red, bold, wavy underline. The note must also say it in words, for example "peste limită".
- `.tt-hours`: the yellow hours cell. Shows the session's duration in hours on its first row (`1`, `1,5`), empty otherwise.
- `.tt-session`: a session column cell. Empty when the slot is free; holds `9.00-10.00 D.B.` when it is a session. A kept session needs no modifier.
- `.tt-session__from`: a second, smaller italic line inside a session cell, for where a moved session came from ("din Ma 13.30") or where a ghost went. Clipped with an ellipsis when the session is one row tall; put the full text in the cell's `title` too.

Session modifiers (one per cell):

| Class | Meaning | Look |
|---|---|---|
| `.tt-session--blocked` | red block (`kind: 'roșu'`) | solid red, the sheet's red cell |
| `.tt-session--absent` | absence, whole day | solid red, bold centred label ("Absent"); render as one session cell (and one hours cell) with `rowspan="21"` |
| `.tt-session--pause` | `kind: 'pauză'` | italic gray text "pauză", no fill, as in the sheet |
| `.tt-session--moved` | proposal: moved session at its new slot | amber with a dark amber border; add `.tt-session__from` and an `.sr-only` "mutată" |
| `.tt-session--ghost` | proposal: the old slot of a moved session | faint peach, dashed amber outline, italic muted text |
| `.tt-session--uncovered` | proposal: the old slot of a session that could not be placed | pale red, dashed red outline; its reasons go in the `.uncovered` panel |
| `.tt-session--conflict` | base week: a session that breaks a rule (`validate`) | pale red, solid 2px red border, bold |

### Uncovered panel

```html
<aside class="uncovered" aria-labelledby="neacoperite">
  <h2 class="uncovered__title" id="neacoperite">Neacoperite (2)</h2>
  <ul class="uncovered__list">
    <li class="uncovered__item">
      <div class="uncovered__session">Joi 16.30-17.30 R.A.</div>
      <ul class="uncovered__reasons">
        <li>Niciun terapeut compatibil liber în intervalul disponibil al copilului.</li>
      </ul>
    </li>
  </ul>
</aside>
```

- `.uncovered`: the red panel of uncovered sessions. Scrolls if long; set its height where you place it.
- `.uncovered__title`: dark red heading with the count.
- `.uncovered__list`, `.uncovered__item`: the list; items are separated by a thin red rule.
- `.uncovered__session`: the session as written in the grid (sheet font, bold), with its day.
- `.uncovered__reasons`: bulleted reasons, one per reason code, in Romanian.
- `.uncovered--empty`: add when nothing is uncovered. The panel turns neutral gray and shows only the title, for example "Toate ședințele au fost plasate."

### Preferences

- `prefers-reduced-motion`: all transitions (only `--dur` 120ms colour fades exist) are switched off.
- `forced-colors`: red blocks keep a solid fill in system colours; moved and conflict cells get a visible outline, since high-contrast mode drops backgrounds and shadows.

## Do's and Don'ts

### Do:

- Keep the sheet's colours exactly; they are how the coordinator recognises the timetable.
- Pair every colour state with text: an `.sr-only` status word, the "peste limită" note, the "Absent" label.
- Use the variables from `theme.css`; add a token there before using a new colour.

### Don't:

- Don't put a colour on kept sessions; neutral is the point.
- Don't use pure red (`--block`) for text, only for blocked cells.
- Don't add cards, rounded panels, shadows, icons or gradients to the grid.
- Don't use the accent green for anything but primary actions and checkboxes.
