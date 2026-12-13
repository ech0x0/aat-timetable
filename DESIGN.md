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
  warn-ink: "#783f04"
  better-ink: "#274e13"
  highlight: "#1155cc"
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
  backdrop: "#0000004d"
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
  md: "6px"
spacing:
  "1": "0.25rem"
  "2": "0.5rem"
  "3": "0.75rem"
  "4": "1rem"
  "6": "1.5rem"
  row-h: "1.375rem"
  ed-row: "2rem"
  col-name: "8.5rem"
  col-time: "3.25rem"
  col-hours: "2.75rem"
  col-session: "11rem"
  toolbar-h: "3rem"
  tabs-h: "2.5rem"
  days-h: "3.25rem"
  gutter: "1rem"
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
  button-danger:
    backgroundColor: "{colors.uncovered-line}"
    textColor: "{colors.sheet-bg}"
    rounded: "{rounded.sm}"
  button-danger-hover:
    backgroundColor: "{colors.uncovered-ink}"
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
  week-note:
    backgroundColor: "{colors.chrome}"
    textColor: "{colors.ink-soft}"
    rounded: "{rounded.sm}"
  week-note-current:
    backgroundColor: "{colors.hours-col}"
    textColor: "{colors.ink}"
    rounded: "{rounded.sm}"
---

# Design System: Orar AAT

All styles live in `src/ui/theme.css`. Import it once at the app root. Every value below is a CSS custom property on `:root` (`--sheet-bg`, `--row-h`, ...); use the variables, never the raw hex.

## Overview

The app is the coordinator's existing timetable, made interactive. The reference is the "Demo 10 copii" sheet in `docs/Date Demo Hackaton AAT.xlsx`: olive day headers, a narrow yellow hours column beside each wide session column, a bright green totals row on top of each therapist block, a pink name column, red cells for blocked time and Times New Roman text. If the coordinator cannot recognise their sheet at a glance, the design is wrong.

Mode is Operate. Light only: the coordinator plans at a desk in an office during the day, same as in Excel. The grid itself stays flat and undecorated; brand lives in the sheet's own colours. The chrome around it (results bar, hover card, warnings) may be a little softer: 6px corners, one floating shadow on the hover card, and short motion that explains what changed after Generează.

## Colors

Restrained, with the sheet's fills as the only colour. New colours come from the same Google Sheets palette the original file uses.

- **Sheet fills** (from the workbook): `--day-head` olive for day headers, `--hours-col` light yellow for hours columns, `--totals` green for the totals row, `--name-col` / `--name-col-alt` pinks for the name column (alternating per therapist block), `--block` pure red for blocked time.
- **Proposal status**: kept is `--kept` (plain white, nothing to look at). Moved is `--moved` amber with a `--moved-line` border; its original slot is `--moved-ghost`, dashed and faint. Uncovered is `--uncovered` pale red with `--uncovered-line` and `--uncovered-ink` text.
- **Pinned** (placed by hand, never moved by Generează): `--pinned` light purple `#d9d2e9` with a `--pinned-line` `#674ea7` border, in the base week and in a proposal. Purple, because blue is the child filter's frame.
- **Child highlight**: `--highlight` blue, the selected-range frame of Google Sheets. Only for the cells of the child picked in the filter, and the picker that drives them. It keeps 3.6:1 against the amber moved fill, so the frame shows on every status.
- **Warning text**: `--warn-ink` dark amber, for headings of soft warnings. The lighter `--moved-line` is a line colour only; as text it fails AA on the pale fills (3.1:1 on `--uncovered`).
- **Before → after**: in the results bar a figure that improved is `--better-ink` dark green, one that got worse `--over-cap-ink`. Text only, never a fill; the numbers themselves say the direction.
- **Over the cap**: `--over-cap-ink` dark red. The sheet writes red text on the green totals row, but pure red there fails contrast (2.7:1), so this darker red (6:1) replaces it.
- **Chrome**: `--chrome` light gray for the toolbar and time gutter, `--chrome-line` for its dividers, `--control-line` for input and button borders (3.4:1 against white).
- **Current week**: the note over a current week that differs from the usual one takes `--hours-col`, the sheet's pale yellow, framed in `--grid-line`: a spreadsheet's message bar, calm and plainly visible, never a warning colour.
- **Accent**: `--accent` dark green, only for the primary actions (Generează, Aprobă, and Importă in the import dialog) and checkboxes.

Every text pair passes WCAG AA; the totals row reaches 14:1 and red cells 5.3:1 with black text. Disabled buttons use `--ink-muted` on `--chrome` (6.3:1): they look quieter through the flat gray fill and thin border, never through faded text.

## Typography

- `--font-sheet` (Times New Roman, with metric-compatible Tinos and Liberation Serif on Linux) at `--text-cell` 1rem, the sheet's own 12pt. Used for everything inside the grid and for session text in the uncovered panel.
- `--font-ui` (Calibri, with Carlito as its metric-compatible fallback) for toolbar, buttons, panels and the time gutter, the way a spreadsheet's chrome differs from its cells.
- Sizes: `--text-title` 1.125rem (h1 only), 1rem (h2), `--text-ui` 0.875rem, `--text-small` 0.8125rem. Bold is the only emphasis; italic means pauză, a moved session's origin, a ghost, or a child's wait between sessions; struck-through text is a session whose child is absent that day.
- Cell text mirrors the sheet's notation: `9.00-10.00 D.B.`, hours as `1,5`.

## Layout

The page fills the window, `--gutter` (1rem) in from each edge, the way a sheet fills Excel's window. Everything starts and ends on those two edges: the toolbar's content, the tabs, the panels, the child filter, the grid and the editors' rules. The page itself never scrolls sideways; only the grid (on tablets) and the editors' wide tables do, inside their own boxes.

**Scaling.** Every size is in rem, and the root font size is fluid: `clamp(100%, 75% + 0.3125vw, 125%)`, rounded to whole pixels. It is 16px up to a 1280px window and grows 1px per 320px of width to 20px at 2560px (17px at 1440, 18px at 1920). Type, row height, the fixed columns, spacing and the gutter all grow together; lines stay 1px. `--row-h` is rounded to whole pixels too (22, 23, 25 and 28px at those widths) so the grid's lines stay crisp. Breakpoints are in rem of the browser's default size, so they do not move with the scaling.

**Columns.** `.tt` is as wide as the page. The name (`--col-name`), time (`--col-time`) and hours (`--col-hours`) columns keep their widths; the five session columns share the rest equally, so each day pair is one fifth of what the name and time columns leave. On tablets `.tt` stops shrinking at `--sheet-min` (day columns of 10rem, 1209px at 16px) and scrolls.

Three layouts, by window width:

- **Desktop, 80rem (1280px) and up.** The grid fits the width, so `.tt-wrap` does not scroll: the page does. The toolbar sticks to the window's top and the grid's header row sticks under it (`--sticky-top`, the toolbar's height); each therapist's name stays in view under the header while their block scrolls. The child filter's day columns stand exactly over the grid's day pairs.
- **Tablet, 40–80rem.** The toolbar wraps. `.tt-wrap` scrolls both ways inside the page with the header row and the name and time columns pinned; its height is capped at `100dvh` minus the toolbar, the tab strip and the page padding, so with no panel above it the grid fills the window.
- **Phone, up to 40rem (640px).** A different layout, not a shrunk sheet: a compact toolbar with a "Fișier" menu, a day switcher and one day of the timetable at a time (see Timetable grid, Phones). Rows, buttons and fields are 2.75rem (44px) tall so every slot and control is a touch target. The page scrolls; the day switcher sticks to the top and each therapist's head row sticks under it.

On any touch screen (`pointer: coarse`) buttons, fields and editor rows are 44px tall as well, and `--toolbar-h` grows to 3.5rem to hold them.

- From top to bottom: the gray toolbar (`--toolbar-h`), the white tab strip (`--tabs-h`), then `main.page`: `--space-4` above, `--space-4` between blocks (`--space-3` from 60rem), `--space-6` below.
- Above the grid, top to bottom: the week note, import warnings, the results bar (proposal only), the per-child approval list (after Optimizează), the uncovered panel, the closed sections (Avertismente, Mesaje de trimis), the child filter, the legend. Warning lists cap at 7.5rem (about four lines) and scroll, so the grid stays in view.
- **One column.** `.page` is a single column at every width: each panel (week note, results, the per-child approval list, Neplasate or the all-placed line, Avertismente, Mesaje de trimis, child filter, legend, grid) spans the whole page, one under another, so an open section always has the full width and nothing is squeezed beside another. Panels never share a line. The grid stays near the top through compact panels instead: the results bar is one band, Neplasate rows are one line each, and the sections stay closed until opened. DOM order is the visual order.
- One grid row is 30 minutes, `--row-h` (22px at 1280), from 08:00 to 18:00 starts: 21 rows per therapist.
- Spacing steps: `--space-1`, `--space-2`, `--space-3`, `--space-4`, `--space-6` (0.25, 0.5, 0.75, 1, 1.5rem).
- Editor sheets use taller rows, `--ed-row` (2rem, 2.75rem on touch), so every cell is a comfortable input.
- A scroll box that holds tables (`.tt-wrap`, `.ed-scroll`) is `position: relative`, so the cells' absolutely placed `.sr-only` labels stay inside it instead of widening the page.

## Elevation & Depth

Flat. Hierarchy comes from fills and lines: thin `--grid-line` between cells, `--grid-line-strong` around the frame, after each session column (so each day pair reads as one unit), under the header and around the totals row. The only shadows are the inset on a pressed toggle button and the hover card, the one thing that floats above the sheet. The uncovered list's faint red scroll edge is not a shadow: it only says more items are hidden past it.

## Shapes

Square, like cells. `--radius` (2px) on buttons, inputs and the uncovered panel. `--radius-md` (6px) on the results tiles, the hover card, the warnings sections and the all-placed line. Chips, count badges and the hover card's status label are pills.

## Motion

Motion only explains a change, and every animation is off under `prefers-reduced-motion`.

- **Generează**: the button reads "Se generează…" for 450ms with a band of light running across it (`.btn--primary[aria-busy="true"]`). Generating is instant; the beat lets the click register before the grid changes.
- **Reveal**: changed cells (moved, old slots, uncovered) fade in one after another, 90ms apart, with a brief deepening of their colour (`.tt-session--enter`, order in `--i`). Uncovered panel items slide in 60ms apart.
- **Counters**: the results bar's numbers count up over 700ms.
- **Jump to cell**: "Arată în orar" scrolls the cell to the middle and blinks a blue frame three times (`[data-flash]`).
- **After Generează**: the page scrolls smoothly back to the top, where the results bar appears. No celebration effect.
- **Panels**: the week note, the results bar, the per-child approval list, the uncovered panel and the warnings rise 6px into place as they appear (`rise-in`, 260ms). Switching tabs fades the page in (200ms).
- **Buttons**: a press sinks a button by 1px. The Fișier menu drops in from 4px above.
- **Toasts** slide up into place and fade out (see Toasts).

## Components

### Base (elements, no class)

`theme.css` sets `box-sizing`, body font and colour, h1 to h3 sizes, link colour, text selection, and borders for `input`, `select` and `textarea`. Checkboxes and radios use the accent. Every focusable element gets a 2px black `:focus-visible` outline; grid cells draw it inset with a white halo so it shows on every fill, including red.

### `.sr-only`

Hides text visually but keeps it for screen readers. Use it to give colour-only states a name, for example `<span class="sr-only">mutată</span>` inside a moved cell, or the label of the empty hours header.

### Page

```html
<header class="toolbar">…</header>
<nav class="tabs" aria-label="Secțiuni">…</nav>
<main class="page">
  <!-- panels, empty state, child filter, grid; or the editors -->
</main>
```

- `.page`: the page (see Layout). A flex column with `--space-4` between its children, each as wide as the page. Children need no margins of their own.

### Toolbar

```html
<header class="toolbar">
  <h1 class="toolbar__title"><img class="toolbar__logo" src="./logo-64.png" alt="" width="64" height="64">Orar AAT</h1>
  <button class="btn toolbar__menu" popovertarget="toolbar-more" aria-haspopup="true" aria-expanded="false">Fișier</button>
  <div class="toolbar__more" id="toolbar-more" popover="auto">
    <h2 class="toolbar__more-title">Fișier</h2>
    <div class="toolbar__group" role="group" aria-labelledby="menu-excel">
      <span class="toolbar__more-label" id="menu-excel">Excel</span>
      <button class="btn">Importă Excel</button>
      <button class="btn">Exportă Excel (săptămâna de bază)</button>
      <button class="btn" title="O foaie pentru fiecare copil (săptămâna de bază)">Exportă orarele copiilor</button>
    </div>
    <div class="toolbar__group" role="group" aria-labelledby="menu-demo">
      <span class="toolbar__more-label" id="menu-demo">Date demonstrative</span>
      <button class="btn">Demo mic (3 terapeuți, 10 copii)</button>
      <button class="btn">Demo mare (6 terapeuți, 20 copii)</button>
    </div>
  </div>
  <div class="toolbar__group toolbar__history" role="group" aria-label="Istoric">
    <button class="btn" title="Anulează: absența lui L. marți (Ctrl+Z)" aria-keyshortcuts="Control+Z">Anulează</button>
    <button class="btn" disabled title="Nu este nimic de refăcut" aria-keyshortcuts="Control+Y Control+Shift+Z">Refă</button>
  </div>
  <div class="toolbar__group" role="group" aria-labelledby="absence-label">
    <span class="toolbar__label" id="absence-label">Absență</span>
    <label>
      <span class="sr-only">Terapeut sau copil</span>
      <select><optgroup label="Terapeuți">…</optgroup><optgroup label="Copii">…</optgroup></select>
    </label>
    <fieldset class="toolbar__days">
      <legend class="sr-only">Zile</legend>
      <label class="toolbar__day toolbar__day--absent" title="Luni: absent">
        <input type="checkbox" checked><span aria-hidden="true">Lu</span><span class="sr-only">Luni, absent</span>
      </label>
      <!-- … Ma, Mi, Jo, Vi -->
    </fieldset>
    <button class="btn">Marchează absent</button>
  </div>
  <div class="toolbar__group toolbar__group--end">
    <button class="btn">Optimizează</button>
    <label class="toolbar__check"><input type="checkbox" checked> Păstrează terapeutul copilului</label>
    <button class="btn btn--primary">Generează</button>
  </div>
</header>
```

- `.toolbar__title`: the `h1`, with the app icon (`.toolbar__logo`, `public/logo-64.png` shown at 2rem, `alt=""` since the title names the app) before "Orar AAT". The same icon is the favicon (`favicon-32.png`, `icon-192.png`) and the home-screen icon (`apple-touch-icon.png`); the browser bar takes its teal, `#06675f`.
- `.toolbar`: gray bar across the window, at least `--toolbar-h` tall, wraps on narrow screens. Its content spans the page: the `h1` (the app title) starts on the grid's left edge and the end group stops on its right edge. On desktops it sticks to the window's top.
- `.toolbar__menu` + `.toolbar__more`: "Fișier ▾", the Excel and demo actions inside a native popover, on every screen, so the bar stays one line (title, Fișier, Anulează and Refă, Absență, Generează) from 1280px up. Its chevron turns up while open (`aria-expanded`, set by the toolbar's script). Above phone width it is a dropdown placed 4px under its button: white, hairline frame, `--radius-md`, a soft shadow; its buttons are borderless menu rows that tint on hover; groups are split by a rule and named by a small muted `.toolbar__more-label` ("Excel", "Date demonstrative"). On phones the bar shows the title and Fișier on its first line, the end group at the right end (on its own line when it does not fit beside them), then the absence group: its select and the day strip share one line and its button wraps under them when it does not fit; Fișier opens the popover as a sheet along the bottom of the screen (gray title bar `.toolbar__more-title`, full-width left-aligned buttons, the page dimmed behind it). Tapping outside or Escape closes it, and so does any button inside it.
- Loading a demo asks no confirmation: its toast offers Anulează instead.
- `.toolbar__sub` + `.export-formats`: "Exportă orarele copiilor" is a disclosure inside the menu (`aria-expanded`, `aria-controls`), not a second popover, so it works the same in the dropdown and the phone sheet. Its chevron points right, then down when open. The formats appear below it as rows indented behind a gray rule: the format name in bold, then a muted `.export-formats__hint` saying what you get (Excel: a sheet per child; PDF: a page per child, opened for printing; CSV: one table of all children). The menu always reopens folded.
- `.toolbar__group`: a cluster of related controls (file, demos, absence, proposal); it wraps inside itself on a narrow screen. Consecutive groups are separated by a thin divider with `--space-2` on both sides (the bar's gap before it, padding after it). Once the bar wraps (under 72rem) the dividers go, since one would start a line, and groups are told apart by a wider gap.
- `.toolbar__days`: the days an absence applies to, several at once: a borderless `fieldset` (`.sr-only` legend "Zile") holding five `.toolbar__day` labels joined into one strip as tall as the select beside it, square inside and `--radius` on the outer corners. Each holds the native checkbox and the short day name ("Lu"); its accessible name is the full one. A picked day takes the pale `--selection` green of a selected range, like a checked cell of the compatibility matrix. `.toolbar__day--absent`: the therapist or child picked beside it is already absent that day; a small `--block` red square after the name, the legend's "Blocat sau absent" mark, plus ", absent" in the `.sr-only` name and the `title`. On phones the strip shares the select's line when it fits and each day is a 44px target.
- `.toolbar__note`: a short muted note inside the Fișier menu (in the current week, under "Exportă Excel": absences are written as blocks). It adds no width of its own (`inline-size: 0; min-inline-size: 100%`) and wraps to the menu's.
- `.toolbar__label`: a short visible name for a group of controls ("Absență"), in `--ink-muted`. Name the group with it (`role="group"` + `aria-labelledby`); the controls keep their own `.sr-only` labels.
- `.toolbar__group--end`: pushed to the right end, no divider. Put the primary actions here.
- `.toolbar__history`: Anulează and Refă, a group of their own between Fișier and Absență, with the usual divider. Plain `.btn`s with `--space-2` side padding (a little tighter than other bar buttons, so the bar stays one line at 1280px). With nothing to undo or redo the button is `disabled` and takes the flat disabled look: `--chrome` fill on the gray bar, `--chrome-line` frame, `--ink-muted` label, so it sinks into the bar while the active one stands out white. Each `title` names the step and the shortcut ("Anulează: absența lui L. marți (Ctrl+Z)"). On phones the pair takes its own line, the two buttons sharing its width.
- `.toolbar__check`: an option of the action beside it ("Păstrează terapeutul copilului", between Optimizează and Generează): a `label` wrapping its checkbox, as tall as a button (44px on touch) with no frame. The label is small text (`--text-small`, `--ink-soft`) on at most two short lines (9.5rem wide), so it reads as a setting of Optimizează rather than another action and leaves the bar room for one line. Its `title` explains both states.
- Bar button labels stay short; menu rows can say it in full ("Demo mic (3 terapeuți, 10 copii)").
- `.btn`: white, gray border, hover and active tints, at least 32px tall. Toggles use `aria-pressed="true"` (pressed look). Use `disabled` or `aria-disabled="true"` for unavailable actions (flat gray, `--ink-muted` label), and `aria-busy="true"` while a long action runs (progress cursor; also change the label, for example "Se generează…").
- `.btn--primary`: dark green, white bold label. Only for Generează, Aprobă and the import dialog's Importă.
- `.btn--danger`: dark red, white bold label. Only for the confirm button of a removal ("Șterge terapeutul").
- `.badge`: a count pill after a label, white bold 0.75rem UI text. `.badge--unplaced` (the chip's red, `--uncovered-line`) on the Orar tab and on each week of the week switch: how many sessions that week leaves unplaced. Put the number in the badge and the word in an `.sr-only` span ("3<span class="sr-only"> neplasate</span>"); render nothing at zero.

### Section tabs

```html
<nav class="tabs" aria-label="Secțiuni">
  <button class="btn" aria-pressed="true">Orar</button>
  <button class="btn" aria-pressed="false"><span>Date<span class="tabs__long">: terapeuți, copii, compatibilități, grupuri</span></span></button>
</nav>
```

- `.tabs`: a white strip `--tabs-h` tall under the toolbar, with a `--control-line` rule along its bottom; the tabs start at the gutter and sit on that rule, like a workbook's sheet tabs.
- `.tabs .btn`: a tab, square at the bottom, gray. The open tab (`aria-pressed="true"`) is white with a bold label and no bottom line, so it runs into the page below.
- `.tabs__long`: the part of a tab label phones drop ("Date" stays). Wrap the whole label in one `span` so the button's flex gap does not split it.

#### Week switch

```html
<nav class="tabs" aria-label="Secțiuni">
  <!-- the two section tabs -->
  <div class="tabs__view" role="group" aria-label="Săptămâna afișată">
    <button class="btn" aria-pressed="true">Săptămâna obișnuită</button>
    <button class="btn" aria-pressed="false">Săptămâna curentă</button>
  </div>
</nav>
```

- `.tabs__view`: the two weeks as one segmented control at the strip's right end, on the page's right edge. It is framed all round and centred in the strip, clear of the rule the tabs sit on, so it never reads as a third sheet tab.
- `.tabs__view .btn`: white, joined on a shared 1px edge, square inside and `--radius` on the outer corners. The chosen week takes the app's pressed toggle (gray, dark frame, inset shadow), the way Excel's view buttons show the active view; its label stays regular, so switching moves nothing.
- On a narrow strip (phones) the labels break onto two lines ("Săptămâna / obișnuită") instead of pushing the tabs off screen, and the switch keeps `--space-1` of air above the rule.

### Week note

```html
<!-- current week, differing from the usual one -->
<p class="week-note week-note--current">
  <span class="week-note__text">Față de săptămâna obișnuită: absență: L. marți.</span>
  <button class="btn">Revino la săptămâna obișnuită</button>
</p>

<!-- usual week while the current one differs, or a current week that does not -->
<p class="week-note">Săptămâna curentă are modificări (absență: L. marți); săptămâna obișnuită rămâne așa cum este.</p>
```

First on the page, above the import warnings. Not shown in the usual week while the current week is the same.

- `.week-note`: one band as wide as the page, `--radius`, at least as tall as a button row plus `--space-1` above and below (taller on touch), so switching weeks does not move the grid. Gray (`--chrome`, `--chrome-line` frame, `--ink-soft` text) like the other information panels.
- `.week-note--current`: the current week, where it differs. Pale yellow `--hours-col`, `--grid-line` frame, black text: a message bar, noticeable without alarm. The button "Revino la săptămâna obișnuită" sits at its right end, `--space-1` in from the frame; with a mouse it is compact (1.75rem, like "Arată în orar"), so the band is one slim line.
- `.week-note__text`: the sentence; it takes the line, and the button drops under it only when both cannot fit (phones).

### Timetable grid

One `<table>`, one `<tbody>` per therapist. Sessions span rows with `rowspan` (rows = duration / 30 min); the hours cell beside a session gets the same `rowspan`. Every cell that belongs to a day carries `data-d` (0–4), and the table carries `data-day`, the day phones show.

```html
<div class="tt-days" role="group" aria-label="Ziua afișată">
  <button class="btn" aria-pressed="true"><span aria-hidden="true">Lu</span><span class="sr-only">Luni</span></button>
  <!-- … Ma, Mi, Jo, Vi -->
</div>
<div class="tt-wrap" tabindex="0">
  <table class="tt" data-day="0">
    <thead>
      <tr>
        <th class="tt-corner" scope="col">Terapeut</th>
        <th class="tt-time" scope="col">Ora</th>
        <th class="tt-hours-head" scope="col" data-d="0"><span class="sr-only">Ore luni</span></th>
        <th class="tt-day" scope="col" data-d="0">Luni</th>
        <!-- … same pair for Marți, Miercuri, Joi, Vineri -->
      </tr>
    </thead>
    <tbody class="tt-block">
      <tr class="tt-head">
        <th colspan="3" scope="rowgroup">
          <div class="tt-head__inner">
            <span class="tt-head__name">A.A.</span>
            <span>8 h · sala 206</span>
            <span class="tt-head__week">14 / 32,5 h pe săptămână</span>
          </div>
        </th>
      </tr>
      <tr class="tt-totals">
        <th class="tt-week" scope="row">14 / 32,5</th>
        <td class="tt-time"></td>
        <td class="tt-total" data-d="0">2,5</td>
        <td class="tt-total-note" data-d="0">din 6,5 h</td>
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
        <td class="tt-hours" rowspan="2" data-d="0">1</td>
        <td class="tt-session" rowspan="2" data-d="0">8.30-9.30 D.B.</td>
        <!-- … -->
      </tr>
    </tbody>
  </table>
</div>
```

- `.tt-wrap`: the grid's box; on tablets the scroll container that makes the sticky header and columns work. Give it `tabindex="0"` so keyboard users can scroll it.
- `.tt`: the table. Fixed layout, as wide as the page, sheet font, tabular numbers. Only `.tt-corner`, `.tt-time` and `.tt-hours-head` set widths; the day headers take the rest.
- `.tt--paint`: add to `.tt` while the base week can be edited (never while a proposal is open). Free, red and pause cells are buttons: press and drag down one therapist's day to select slots (the range is `[data-selected]`: `--selection` fill and a 2px `--accent` frame, like a selected range in a spreadsheet; it stops at the first session). Release, a tap, or Enter/Space opens the edit dialog; losing window focus mid-drag drops the selection. Touch never drags, so a swipe still scrolls. Each editable cell (free, red, pause, session) holds a `.tt-cell-btn`: a transparent native button covering the cell, `aria-haspopup="dialog"`, labelled in `.sr-only` ("Liber, luni 10.00", "Blocat, luni 8.00", "Modifică ședința"), so the cell stays a table cell and is announced as a button. Session cells have a pointer cursor and open the session's dialog. Cells get the spreadsheet `cell` cursor, no text selection, and a hover frame (green on free cells, black on red cells).
- `.edit-dialog` (with `.import-dialog`'s frame): for slots, "{Terapeut}, {Zi} {9.00}" as title, a `Copil` select (compatible children first, "— alegeți un copil —" placeholder) and a `Până la` select, then Închide, Marchează blocat or Deblochează (when the range has red), Marchează pauză or Șterge pauza (when it has a pause), and Adaugă ședința (primary, off until a child is picked). If the new session breaks hard rules, the dialog shows "Ședința încalcă reguli" with the rules as chips (`.edit-dialog__reasons`) and Anulează (focused) / Continuă. For a session: Închide, Eliberează (pinned only) and Elimină ședința (`.btn--danger`). Every edit answers with a toast that offers Anulează.
- `.tt-corner`: header cell over the name column, sticky in both directions.
- `.tt-time`: the 30-minute row header (`8.00`, `8.30`, ...), styled like a spreadsheet's row numbers and pinned left. Also used for the "Ora" header and the empty cell in the totals row.
- `.tt-day`: day header, olive, uppercase (write "Luni", CSS shows LUNI).
- `.tt-day--child-absent` + `.tt-day__absent`: while a child is picked in the filter, the heading of a day that child is absent ends in a note, `<span class="tt-day__absent"> · A.S. absent</span>`. The note is regular small UI text, not uppercase, so the day name stays the heading and the note reads as the app's remark. The heading keeps its olive; on a narrow column the note is the part the ellipsis takes.
- `.tt-hours-head`: the empty yellow header above each hours column. Put an `.sr-only` label in it.
- `.tt-block`: one therapist. Its first row is `.tt-totals`; even blocks get the lighter name pink automatically.
- `.tt-name`: the name column cell spanning all 21 slot rows. `.tt-name__inner` holds the lines (first line bold: the name; then contract, specialty, room) and stays visible while the block scrolls.
- `.tt-totals`: the green totals row. `.tt-week` holds the weekly total against the cap (`14 / 32,5`), under the name column. `.tt-total` holds a day's hours in the hours column; `.tt-total-note` sits in the session column next to it (the cap, for example "din 6,5 h").
- `.tt-total--over`: add to both `.tt-total` and `.tt-total-note` when a day (or `.tt-week` when the week) exceeds the cap: dark red, bold, wavy underline. The note must also say it in words, for example "peste limită".
- `.tt-hours`: the yellow hours cell. Shows the session's duration in hours on its first row (`1`, `1,5`), empty otherwise.
- `.tt-session`: a session column cell. Empty when the slot is free; holds `9.00-10.00 D.B.` when it is a session. A kept session needs no modifier.
- `.tt-session__from`: a second, smaller italic line inside a session cell, for where a moved session came from ("din Ma 13.30") or where a ghost went. Clipped with an ellipsis when the session is one row tall; the hover card shows it in full.
- `.tt-session--dim`: with a results tile picked, every session of another status fades to 25% so the picked ones stand out. An old slot counts as moved.
- `.tt-session--enter`: a changed cell's entrance (see Motion). Set `--i` on the cell to its place in the proposal (capped at 12).
- `data-sid`: the session id on placed and uncovered cells, so "Arată în orar" can find its cell.

Session modifiers (one per cell):

| Class | Meaning | Look |
|---|---|---|
| `.tt-session--blocked` | red block (`kind: 'roșu'`) | solid red, the sheet's red cell |
| `.tt-session--absent` | absence, whole day | solid red, bold centred label ("Absent"); render as one session cell (and one hours cell) with `rowspan="21"` |
| `.tt-session--pause` | `kind: 'pauză'`, a pause drawn on the grid (pauses are manual only) | italic gray text "pauză", no fill, as in the sheet |
| `.tt-session--moved` | proposal: moved session at its new slot | amber with a dark amber border; add `.tt-session__from` and an `.sr-only` "mutată" |
| `.tt-session--ghost` | proposal: the old slot of a moved session | faint peach, dashed amber outline, italic muted text |
| `.tt-session--uncovered` | proposal: the old slot of a session that could not be placed | pale red, dashed red outline; its reasons go in the `.uncovered` panel |
| `.tt-session--pinned` | a session placed by hand (`pinned`) | light purple with a purple border; add an `.sr-only` ", fixată". If it breaks a hard rule, a `.tt-session__warn` red "!" disc after the text (`aria-hidden`) plus an `.sr-only` ", încalcă reguli"; the rules are listed in its hover card and in its edit dialog (phones have no hover) |
| `.tt-session--conflict` | base week: a session that breaks a rule (`validate`) | pale red, solid 2px red border, bold |

#### Phones

Up to 40rem the grid shows one day for every therapist, so a session reads at full width instead of in a sliver of a five-day sheet.

- `.tt-days`: the day switcher, phones only. Five equal buttons, Lu Ma Mi Jo Vi, drawn as the sheet's day headers (sheet face, bold, uppercase, strong lines); the open day (`aria-pressed="true"`) is olive `--day-head`. It sticks to the window's top (`--days-h` tall) and sits right on the grid, its bottom line the grid's top frame. The visible label is the short name, the accessible name the full one. It opens on today's day, or Monday at the weekend.
- The table keeps only the time column and the open day's hours and session columns (`.tt[data-day="n"]` hides every `[data-d]` cell of the other days). The header row folds to zero height but still sets the column widths and names the columns for screen readers. The name column and `.tt-week` are hidden.
- `.tt-head`: phones only, the first row of each block. A pink band (`--name-col`, alternating like the name column) with the name in bold, then contract, specialty and room, and the week's hours against the cap at the right (`.tt-head__week`; with `.tt-total--over` when over the cap, plus an `.sr-only` "peste limită"). It is the block's `rowgroup` header on phones and sticks under the switcher while its block scrolls by, so the current therapist is always named.
- Then the green totals row for that day (the hours and "din 6,5 h"), then the 21 slot rows, each 44px tall so a tap on a free or red cell opens the edit dialog comfortably. Hover frames only apply where the pointer can hover, so a tap leaves no frame behind.

`.tt-session--child-absent` combines with a status: a session with a child marked absent that day (this week), which Generează will move to another day. Its text is struck through in `--ink-soft`, like a cancelled line in a sheet, with no fill of its own, so it reads on a kept, moved or pinned cell and never competes with amber or purple. Add an `.sr-only` ", copil absent în această zi"; the hover card names the child ("Absent în această zi"), which matters for a group session, where only that child's part moves.

`.tt-session--highlight` also combines with the others: add it to every cell of the child picked in the filter (kept, moved, ghost or uncovered). It draws a 2px `--highlight` frame inside the cell, like a selected range, and leaves the status fill alone. On a moved cell the amber line moves just inside the blue frame; on a ghost or uncovered cell the dashed line does. Kept cells stay white: the frame is the only mark.

### Results bar

Shown only while a proposal is open, first on the page, above the uncovered panel.

```html
<section class="results" aria-labelledby="results-title">
  <h2 class="results__title" id="results-title">Rezultatul generării</h2>
  <div class="results__tiles" role="group" aria-label="Evidențiază în orar">
    <button class="results__tile results__tile--kept" aria-pressed="false">
      <span class="results__count"><span aria-hidden="true">31</span><span class="sr-only">31</span></span>
      <span class="results__label">Păstrate</span>
    </button>
    <!-- --moved, --uncovered; add results__tile--zero when the count is 0 -->
  </div>
  <dl class="results__summary" aria-label="Înainte și după propunere">
    <div class="results__metric results__metric--better">
      <dt>Așteptări de peste 30 de minute</dt>
      <dd><span aria-hidden="true">5 → 3</span><span class="sr-only">înainte 5, după 3</span></dd>
    </div>
    <!-- --worse when the figure grows; no modifier when equal -->
    <div class="results__metric"><dt>Familii de anunțat</dt><dd>7</dd></div>
  </dl>
  <p class="results__hint">Apăsați pe un număr pentru a evidenția acele ședințe în orar.</p>
</section>
```

- `.results`: stacked below 60rem (title, tiles, figures, hint). From 60rem one band: the title labels the row on the left, the tiles follow (each at least 8.5rem, padding `--space-1`, the count 1.375rem) with the hint under them, and the before → after figures take the rest of the width.
- `.results__tiles`: three equal tiles in a row, on phones too (number over label there).
- `.results__tile`: a toggle button. White, a hairline frame and a 4px bar on the left in its status line colour (gray, dark amber, red). Picked (`aria-pressed="true"`) it takes its status fill and a full frame, and the grid dims every other status (`.tt-session--dim`). Picking it again shows everything.
- `.results__count`: the number, 1.75rem bold, counting up (see Motion); the moving digits are `aria-hidden`, the final value is in an `.sr-only` twin. Dark red on the uncovered tile; muted gray on any tile at zero (`.results__tile--zero`).
- `.results__hint`: one muted line saying what a click does.
- `.results__summary`: what the proposal changes, as plain figures rather than more tiles: a wrapping row of `.results__metric`, each the label in `--ink-soft` then the value in bold (`5 → 3`, tabular numbers, never broken). `.results__metric--better` colours the value `--better-ink`, `--worse` `--over-cap-ink`.

### Per-child approval

After Optimizează, right under the results bar: each child whose week changes, with a checkbox. Aprobă applies only the ticked ones. Not shown after Generează (all or nothing there).

```html
<section class="approval" aria-labelledby="approval-title">
  <h2 class="approval__title" id="approval-title">Modificări pe copii: se aprobă 6 din 7 copii</h2>
  <p class="approval__hint">Bifați copiii ale căror modificări le aprobați. Pentru ceilalți, orarul rămâne exact ca acum.</p>
  <div class="approval__all">
    <button class="btn">Bifează tot</button>
    <button class="btn">Debifează tot</button>
  </div>
  <ul class="approval__list">
    <li class="approval__item">
      <label class="approval__check"><input type="checkbox" checked> <span class="approval__child">M.B.</span></label>
      <div class="approval__changes">
        <ul class="approval__lines">
          <li class="approval__line">miercuri 09:00 → 11:00, terapeut Ș.</li>
          <li class="approval__line">miercuri 12:00 → 11:00, terapeut Ș.</li>
        </ul>
        <p class="approval__gain">așteptare: 1 h 30 → 0; cea mai mare mutare: 2 h</p>
      </div>
    </li>
    <!-- children whose changes depend on each other share one row and one checkbox -->
    <li class="approval__item approval__item--off">
      <label class="approval__check"><input type="checkbox"> <span class="approval__child">D.C. + N.D.</span></label>
      <div class="approval__changes">
        <span class="approval__who">D.C.</span>
        <ul class="approval__lines">…</ul>
        <p class="approval__gain">…</p>
        <p class="approval__linked">se schimbă împreună cu N.D.</p>
      </div>
      <div class="approval__changes">…N.D.…</div>
    </li>
  </ul>
</section>
```

- `.approval`: UI font. From 60rem the title (`.approval__title`, 1rem bold like the results title) and the muted small `.approval__hint` stand on the left, `.approval__all` (Bifează tot, Debifează tot) at the right end, the list under them across the page. Below 60rem they stack. The button that would change nothing is `disabled`. With a mouse the two buttons are compact (1.75rem), like "Arată în orar".
- `.approval__list`: white, `--chrome-line` frame, `--radius-md`, like the warnings box; rows split by a `--chrome-line` rule. It shows about seven rows (`min(20rem, 50dvh)`), then scrolls, snapping whole rows, so the grid stays in view.
- `.approval__item`: one row per child, or per linked group. From 60rem the rows share four columns through subgrid, so they line up like a sheet: the checkbox and child, the child's name for each part of a linked group (`.approval__who`), the changed sessions (`.approval__lines`, one `.approval__line` each), then the gain. `.approval__changes` is `display: contents` there. Below 60rem a row stacks, its changes in line with the initials after the checkbox.
- `.approval__check`: the `label` around the checkbox and `.approval__child`, the initials in the sheet face, bold ("D.C. + N.D." for a linked group). `.approval__who` is the same face, naming each part of a group.
- `.approval__gain`: the gain in waiting and the largest shift ("așteptare: 1 h 30 → 0; cea mai mare mutare: 2 h"), bold, tabular figures, in its own column so every gain starts on one line and the eye runs down them.
- `.approval__linked`: "se schimbă împreună cu N.D.", small and muted under the sessions: why one checkbox covers several children.
- `.approval__item--off`: an unticked row. The `--chrome` gray of a disabled button with `--ink-muted` text, and the gain no longer bold: this child stays as now. The change is clear across the whole row, not only in the checkbox.

### Uncovered panel

```html
<aside class="uncovered uncovered--compact" aria-labelledby="neacoperite">
  <h2 class="uncovered__title" id="neacoperite">Neplasate (1)</h2>
  <ul class="uncovered__list">
    <li class="uncovered__item" style="--i: 0" title="Copil indisponibil">
      <div class="uncovered__head">
        <span class="uncovered__session">Vineri 14.00-15.30 A.S. (terapeut A.A.)</span>
        <button class="btn uncovered__show">Arată în orar<span class="sr-only">: Vineri 14.00 A.S.</span></button>
      </div>
      <details class="why-not">
        <summary class="why-not__title">De ce nu<span class="why-not__hint"> · se poate plasa oricum</span></summary>
        <ul class="why-not__list">
          <li class="why-not__line">A.A.: ar lucra 7 h din 6,5 h marți</li>
        </ul>
        <p class="why-not__nearest-title">Cele mai apropiate variante:</p>
        <p class="why-not__nearest">
          <span class="why-not__nearest-text">marți 10:00–11:00 cu A.A. (depășește limita zilnică cu 0,5 h)</span>
          <button class="btn why-not__place">Plasează oricum</button>
        </p>
        <p class="why-not__nearest">
          <span class="why-not__nearest-text"><strong class="why-not__other-day">altă zi:</strong> vineri 16:00–17:00 cu A.A. (…)</span>
          <button class="btn why-not__place">Plasează oricum</button>
        </p>
        <!-- up to three -->
      </details>
    </li>
  </ul>
</aside>

<details class="warnings">
  <summary class="warnings__summary">Avertismente (4)<span class="warnings__note">nu blochează orarul</span></summary>
  <ul class="uncovered__warnings">
    <li class="uncovered__warning uncovered__warning--new"><span class="warnings__age warnings__age--new">nou</span> <span class="chip chip--warn">Așteptare lungă</span> …</li>
    <li class="uncovered__warning"><span class="warnings__age">există deja</span> <span class="chip chip--warn">Sub ținta de ore</span> …</li>
  </ul>
</details>

<!-- no proposal open: a long wait with a fix -->
<li class="uncovered__warning">
  <span class="chip chip--warn">Așteptare lungă</span> Joi D.C.: Copilul așteaptă peste 30 de minute între ședințe …
  <p class="gap-fix">
    <span class="gap-fix__text">Cea mai mică schimbare: mută 08:00–10:00 (terapeut A.A.) la 12:00–14:00, cu 4 h mai târziu.</span>
    <button class="btn gap-fix__move" aria-label="Mută oricum: D.C. joi">Mută oricum</button>
  </p>
</li>

<details class="warnings messages">
  <summary class="warnings__summary messages__summary">Mesaje de trimis (7)<span class="warnings__note">pentru familiile și terapeuții cu orar schimbat</span></summary>
  <button class="btn messages__copy-all">Copiază toate<span class="sr-only"> mesajele</span></button>
  <ul class="messages__list">
    <li class="messages__item"><textarea class="messages__text" readonly>…</textarea><button class="btn">Copiază</button></li>
  </ul>
</details>
```

- `.uncovered`: the red panel of uncovered sessions (or, with no proposal, the base week's unplaced ones). Scrolls if long.
- `.uncovered__title`: dark red heading with the count. The kept/moved/uncovered counts live in the results bar, not here.
- `.uncovered__list`, `.uncovered__item`: one row per session, separated by a thin red rule; items slide in one after another. A faint red edge, top or bottom, marks items hidden past the scroll; it disappears once the list is scrolled to that end. The reason codes are only the item's `title`: "De ce nu" says the same in full, so there are no reason chips in the list.
- `.uncovered--compact`: the list of Neplasate, in an open proposal and after approval. Each item is one closed row: the session, "Arată în orar", "De ce nu" folded. From 60rem the rows share three columns through subgrid (`.uncovered__head` is `display: contents`): the session at its natural width, the button, then "De ce nu" in the rest, so the rows line up like a sheet; an item with no button (an approved week) lets "De ce nu" start in the button's column. Rows align on their text baseline, so opening "De ce nu" grows the row downward and moves nothing in it. The list shows four rows (`--unc-row`: the compact button, its padding and the rule) and scrolls a whole row at a time (`scroll-snap`), so its edge never cuts through a line of text; while any "De ce nu" is open the list shows everything instead. Below 60rem the session and button share a line, "De ce nu" sits under them, and the list does not cap: the page scrolls.
- `.uncovered__head`: the session (`.uncovered__session`, a `span` in the sheet font, bold, with day and "terapeut X") and, for an open proposal, `.uncovered__show` ("Arată în orar"), which scrolls the grid to the session's old slot and flashes it.
- `.why-not`: a native `<details>`, closed, under or beside the session: why each compatible therapist cannot take the session. Small UI text. Its `summary`, `.why-not__title`, is bold dark red with the disclosure triangle and underlines on hover; `.why-not__hint` (" · se poate plasa oricum", regular, black) says there is a slot to place it anyway without opening it. Open, the lines (`.why-not__line`, one per therapist, `--ink-soft`) stack under the summary's words, each starting with the therapist's name. No bullets.
- `.why-not__nearest-title`: "Cea mai apropiată variantă:" (one slot) or "Cele mai apropiate variante:" (several), bold black, `--space-2` under the lines and indented with them.
- `.why-not__nearest`: one of up to three nearest slots that only bend a limit, stacked `--space-1` apart under the title, indented with the lines. A white row framed in faint red, like a free cell of the sheet: the sentence (`.why-not__nearest-text`, black) on the left and `.why-not__place` ("Plasează oricum") at the right end; on phones the button drops under the sentence. The button is outlined and bold, never filled, so Aprobă stays the one solid action on the page. `.why-not__other-day`: a `strong` "altă zi:" opening the sentence when the slot is on another day than the session, bold dark amber (`--warn-ink`), so a day change is never missed.
- `.uncovered--ok`: an open proposal with nothing uncovered. Pale green with a green frame, `--radius-md`, and only the title, "Toate ședințele au fost plasate.", at summary size, one slim line like the closed sections under it. With no proposal and nothing unplaced the panel is not shown at all.
- `.warnings`: soft warnings (child waits, hours) in a native `<details>`, closed by default so the grid stays near the top. Gray, `--radius-md`; the summary is dark amber and bold with a muted `.warnings__note` ("nu blochează orarul"), underlined on hover. Open, it holds the `.uncovered__warnings` box (white here, amber frame, caps at 7.5rem and scrolls), each item starting with a `.chip--warn`.
- `.warnings__age`: with a proposal open, each warning starts with whether the proposal brought it: "nou" (`--new`, bold dark amber) or "există deja" (muted), 0.75rem, a fixed width so the chips after them line up. `.uncovered__warning--new`: the new warning's row takes the pale `--moved-ghost` amber, edge to edge.
- `.gap-fix`: with no proposal open, a wait over 30 minutes that has a fix shows it under the warning's sentence: the same row as `.why-not__nearest`, so "Plasează oricum" and "Mută oricum" read as one family. A white row the full width of the warning, `--space-1` above and below, framed in faint amber (`--moved-line` at 45%) to belong to the warning list: the sentence (`.gap-fix__text`, black, starting "Cea mai mică schimbare:") on the left and `.gap-fix__move` ("Mută oricum", outlined and bold like `.why-not__place`) at the right end; on phones the button drops under the sentence. A warning with several fixes stacks one row each.
- `.messages`: "Mesaje de trimis", texts ready to send to each family and therapist whose week changes, in the same closed section (`.messages__summary` is black, not amber: nothing is wrong). Open: `.messages__copy-all` ("Copiază toate") first, then `.messages__list`, one `.messages__item` per person: a read-only `.messages__text` textarea and its own Copiază. Shown for an open proposal and for an approved current week (compared with the usual week).

### Chips

`.chip`: a short tag before a reason's sentence (hover card, edit dialog, warnings). A pill, white bold 0.75rem UI text on dark red (`--uncovered-line`, 5.9:1). `.chip--warn` is dark amber (`--warn-ink`) for warnings that do not block a session. The count `.badge` (see Toolbar) uses the same pill.

### Legend

```html
<section class="legend" aria-label="Legendă">
  <ul class="legend__list">
    <li class="legend__item"><span class="legend__swatch legend__swatch--moved" aria-hidden="true"></span>Mutată</li>
  </ul>
</section>
```

One line right above the grid, small UI text. Each swatch draws the fill and line of the grid cell it explains: `--kept`, `--moved`, `--ghost` (Locul vechi), `--uncovered` (Neplasată, dashed), `--pinned` (Fixată manual), `--blocked` (Blocat sau absent). The four proposal swatches show only while a proposal is open; Fixată manual and Blocat sau absent always show.

- `.legend__hint`: with no proposal (the grid is editable), one muted small line under the swatches saying how to edit: drag over free or red cells to add a pinned session, block or unblock; click a session to remove or release it. At most 90 characters wide.

### Hover card

```html
<div class="hovercard" role="tooltip" style="left: …; top: …">
  <div class="hovercard__head">
    <span class="hovercard__title">17.30-18.30 A.S.</span>
    <span class="hovercard__status hovercard__status--moved">Mutată</span>
  </div>
  <p class="hovercard__day">Vineri</p>
  <dl class="hovercard__rows"><div class="hovercard__row"><dt>Copil</dt><dd>A.S.</dd></div> …</dl>
  <ul class="hovercard__reasons"><li><span class="chip">…</span> …</li></ul>
</div>
```

- Shown while the pointer is over a session, old-slot or uncovered cell, on devices that can hover only. It replaces the cells' native `title` tooltips. It hides on any scroll or resize, since it would point at the wrong cell.
- `.hovercard`: fixed, white, hairline frame, `--radius-md`, one soft shadow, UI font, `pointer-events: none`. It sits 6px under the cell, or above it when there is no room below, and stays 8px inside the window. Its width is `max-content` (14 to 20rem), so the size measured before placing it is the size it shows at.
- `.hovercard__title`: the cell text in the sheet face, bold. `.hovercard__status`: a pill in the cell's status look (`--kept`, `--moved`, `--ghost` dashed, `--uncovered` dashed).
- `.hovercard__rows`: label/value pairs (Copil, Terapeut · sala, Durata, Mutată din / Mutată în, Absent în această zi, Notă), labels muted.
- `.hovercard__reasons`: for an uncovered cell, under a hairline: one chip and sentence per reason.

### Excel import

```html
<dialog class="import-dialog" aria-labelledby="import-title">
  <h2 id="import-title">Importă Excel</h2>
  <fieldset>
    <legend>Foaia „Orar” a fost modificată față de datele salvate în fișier.</legend>
    <label><input type="radio" name="source"> Folosește datele complete (…)</label>
    <label><input type="radio" name="source"> Folosește foaia Orar (…)</label>
  </fieldset>
  <!-- or: -->
  <p class="import-dialog__note">Fișierul are 3 foi și se importă una singură. Am ales „Demo 10 copii”, …</p>
  <p class="import-dialog__note">Formatul AAT nu conține grupurile și disponibilitatea copiilor: …</p>
  <label>Foaia cu orarul <select>…</select></label>
  <p>Importul înlocuiește datele și săptămâna de bază curente.</p>
  <p role="alert">…</p>
  <div class="import-dialog__actions">
    <button class="btn">Anulează</button>
    <button class="btn btn--primary">Importă</button>
  </div>
</dialog>

<aside class="uncovered uncovered--empty import-warnings" aria-labelledby="import-warnings">
  <h2 class="uncovered__title" id="import-warnings">Avertismente (3)</h2>
  <ul class="uncovered__warnings"><li class="uncovered__warning">…</li></ul>
  <button class="btn">Închide</button>
</aside>
```

- `.import-dialog`: a native modal `<dialog>` opened with `showModal()`, drawn like a spreadsheet dialog: square frame in `--grid-line-strong`, the first `h2` as a gray title bar, white body, the page dimmed behind it with `--backdrop`. Its only modal, because the import replaces all data and must not be half-done.
- Inside it: a `fieldset` (thin gray frame, bold legend) of radio `label`s with the radio aligned to the first line of long text; or the sheet picker: `.import-dialog__note` lines (small, `--ink-soft`: which sheet was pre-selected and why, and what the AAT format cannot carry), then a direct child `label` with its `select` on one line. Plain `p` for the consequence. `p[role="alert"]` shows a failed read in pale red with a red frame.
- `.import-dialog__actions`: the buttons, right-aligned at the bottom: Anulează (plain) first, then Importă (`.btn--primary`).
- On phones the dialog is a full-width sheet on the bottom edge of the screen, square, framed only on top; the two buttons share its width.
- `.import-warnings`: the messages of the last import, on the neutral `.uncovered--empty` panel with the amber `.uncovered__warnings` list, which caps at 7.5rem and scrolls like every warning list; the Închide button sits under it.

### Child filter

Sits between the panels and the grid, as wide as the page. With no child picked it is a plain row of controls on the page: heading, label, select. With a child picked it becomes a small framed sheet, `--space-4` above the grid: a gray lead column as wide as the grid's name and time columns, then the child's five days sharing the rest equally, the same way the grid's day pairs do, so on desktops each day stands exactly over the same day of the timetable below. The sheet has the table's strong frame on the top, left and bottom; the last day's line closes the right. On phones the sheet stacks: the lead runs full width, then one row per day, the olive day name on the left (6.5rem) and the day's entries beside it.

```html
<section class="child-filter" aria-labelledby="child-filter-title">
  <h2 id="child-filter-title">Programul unui copil</h2>
  <label class="child-filter__pick">Copil <select>…</select></label>
  <button class="btn child-filter__export">Exportă orarul</button>
  <!-- after a failed export: <p class="child-filter__error" role="alert">…</p> -->
  <p class="child-filter__total">A.S.: 4 h pe săptămână (în propunere)</p>
  <ol class="child-filter__days">
    <li class="child-filter__day">
      <h3>Marți</h3>
      <ul class="child-filter__list">
        <li class="child-filter__session">9.00-10.00 A.A. (sala 206)</li>
        <li class="child-filter__gap">Așteaptă 30 min (10.00-10.30)</li>
        <li class="child-filter__session child-filter__session--moved">10.30-11.30 L. (sala 108), mutată</li>
      </ul>
    </li>
    <li class="child-filter__day">
      <h3>Miercuri</h3>
      <p class="child-filter__none">Nicio ședință.</p>
    </li>
    <!-- … one per day -->
  </ol>
</section>
```

- `.child-filter`: the section. The layout switches on whether `.child-filter__days` is present; nothing else to add. The lead column is 1px narrower than name plus time, because the section's own left line stands where the table's does.
- `.child-filter__pick`: the label and its select. With a child picked, the select fills the lead column and takes the `--highlight` blue border, tying it to the framed cells in the grid.
- `.child-filter__export`: "Exportă orarul", the picked child's timetable as one file to send to the family; a plain button under the picker in the lead column.
- `.child-filter__error`: a failed export, pale red with a red frame and dark red text, like the import dialog's error.
- `.child-filter__total`: the child's weekly hours on the totals-row green, bold, in the lead column.
- `.child-filter__days`: the five day columns (`repeat(5, minmax(8rem, 1fr))`), white, with the grid's strong line after each day. On tablets they narrow to 8rem each, then scroll sideways inside the sheet.
- `.child-filter__day`: one day; its `h3` is the olive uppercase day header of the timetable.
- `.child-filter__list`: the day's entries, each one a sheet cell at least a grid row tall, in the sheet face; long text wraps inside the column.
- `.child-filter__session`: a session, kept look (white). `--moved`: amber fill and line, as in the grid. `--uncovered`: pale red with a dashed red line and dark red text. The entry text also says "mutată" or "neplasată".
- `.child-filter__gap`: a wait between two sessions, italic gray like a pauză cell. `--long` (over 30 minutes): the amber warning fill and frame of `.uncovered__warnings`, with black text; the entry also says "peste 30 min".
- `.child-filter__none`: "Nicio ședință.", italic gray.

### Empty state

```html
<section class="empty" aria-labelledby="empty-title">
  <h2 id="empty-title">Săptămâna nu are nicio ședință.</h2>
  <p>Încărcați un orar cu <strong>Importă Excel</strong> din bara de sus, …</p>
</section>
```

- `.empty`: shown above the grid when there are no therapists or no sessions. Plain white block in the page column, `--space-6` of room under the text and a thin chrome rule; the heading at title size, the text at 1rem and at most 65 characters wide. Control names are bold, not drawn as buttons, so nothing looks clickable that is not.

### Constraint editors

The editors are more sheets: the same thin grid lines, strong frame, Times New Roman cells and sheet fills as the timetable, with every cell an input. They live in `src/ui/editors/` and fit both a full-width tab and a narrow side drawer: each wide table keeps its natural width and scrolls sideways inside `.ed-scroll` with its first column pinned, on a phone too. The children's sheet is the exception: it spans the page like the timetable (see `.ed-table`). On touch screens every row is 44px tall.

```html
<div class="ed">
  <section class="ed-section" aria-labelledby="t">
    <h2 id="t">Terapeuți (3)</h2>
    <div class="ed-scroll">
      <table class="ed-table">
        <thead>
          <tr>
            <th scope="col" class="ed-col-name">Nume</th>
            <th scope="col" class="ed-col-contract">Contract</th>
            <th scope="col" class="ed-col-caps">Limite</th>
            <!-- … -->
            <th scope="col" class="ed-col-action"><span class="sr-only">Acțiuni</span></th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td class="ed-name"><input class="ed-cell" aria-label="Nume, A.A." value="A.A."></td>
            <td><select class="ed-cell" aria-label="Contract, A.A.">…</select></td>
            <td class="ed-note">max 6,5 h/zi, 32,5 h/săpt.</td>
            <td><button class="ed-del" aria-label="Șterge terapeutul A.A.">Șterge</button></td>
          </tr>
          <tr class="ed-confirm">
            <td colspan="6">
              <div role="group" aria-labelledby="m">
                <p id="m">Ștergi terapeutul A.A.? Are 12 ședințe în orar, …</p>
                <div class="ed-confirm__actions">
                  <button class="btn btn--danger">Șterge terapeutul</button>
                  <button class="btn">Anulează</button>
                </div>
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
    <button class="btn ed-add">Adaugă terapeut</button>
  </section>
</div>
```

- `.ed`: the editors' root, sections stacked with `--space-6` between them. It has no padding of its own: it sits in `.page`, so its left edge and the rules between sections line up with the timetable's. `.ed-section`: one editor; consecutive sections are divided by a thin chrome rule.
- `.ed-hint`: muted one- or two-line instructions under a heading (the input format, what an empty cell means), at most 90 characters wide and wrapped without a lone last word. Inputs that follow the format point at it with `aria-describedby`.
- `.ed-warning`: a row under a child whose Max./zi is shorter than one of their sessions; its list is in `--warn-ink`.
- `.ed-scroll`: horizontal scroll container around a wide table. `.ed-table` keeps its column widths (`max-content`) and never squeezes cells.
- `.ed-table`: the sheet. Header cells are bold sheet text over a strong rule. Column widths come from classes on the header cells: `.ed-col-name`, `.ed-col-contract`, `.ed-col-caps`, `.ed-col-text`, `.ed-col-room`, `.ed-col-initials` (5rem; 4rem below 85rem), `.ed-col-group`, `.ed-col-hours` (5.5rem, 5rem below 85rem: an hours figure such as "Ore/săpt.", "Max./zi" or "Max. bloc", wide enough for the "nelimitat" placeholder). Below 85rem the narrower columns leave each day room for two intervals ("8.00-12.00, 16.00-18.00"), `.ed-col-action` (4rem), and `.ed-day` (olive, uppercase, like the timetable's day headers). The children's sheet (the table with `.ed-day` columns: initials, five days, Ore/săpt., Max./zi, Max. bloc, action) spans the page (`table-layout: fixed`): the other columns keep their widths and the five days share the rest, about 10rem each at 1280px and 11rem at 1440px. Below 9.5rem a day it stops shrinking and scrolls inside `.ed-scroll`.
- `.ed-therapist`: a therapist as a column header (the compatibility matrix), in the name-column pink.
- `.ed-name`: a therapist name cell, pink and bold, as in the timetable. `.ed-rowhead`: a child's row header (`th scope="row"`), gray like a spreadsheet's row numbers. Both stay pinned left while the table scrolls.
- `.ed-note`: read-only derived text in a cell (the caps a contract gives), small UI font.
- `.ed-cell`: an `input` or `select` that fills its cell, borderless. Hover draws a thin frame, focus the inset black outline with a white halo. Placeholders are italic and muted ("nu vine", "fără țintă", "nelimitat", "ca acum").
- `.ed-cell[aria-invalid="true"]` + `.ed-error`: a rejected entry. The cell turns pale red with a red frame and keeps the typed text; the message sits under it in the same cell (`role="alert"`, linked with `aria-describedby`) and wraps to the cell's width. Escape restores the saved value.
- `.ed-check`: a `label` wrapping a checkbox (with an `.sr-only` sentence such as "A.S. poate lucra cu A.A."); the whole cell is the hit area. Checked cells take the pale `--selection` green so the matrix reads at a glance.
- `.ed-del`: a quiet text button that fills the action cell ("Șterge", or "Adaugă" on the blank last row `.ed-new`). Hover tints it pale red (gray on `.ed-new`).
- `.ed-confirm`: a full-width row under the row being removed, pale red like the uncovered panel. It states how many sessions the removal affects and what happens to them, then `.btn--danger` and Anulează. Focus starts on Anulează; Escape cancels.
- `.ed-add`: the "Adaugă …" button under a table; the new row's first cell takes focus with its text selected.
- `.ed-pair` / `.ed-sub`: two small sheets side by side (allowed and forbidden groups) that stack when narrow; a subgrid keeps both tables starting on the same line.

### Toasts

```html
<div class="toasts" role="region" aria-label="Notificări">
  <div class="toast" role="status">
    <span class="toast__icon" aria-hidden="true">✓</span>
    <p class="toast__text">Propunerea a devenit noua săptămână de bază.</p>
    <button class="toast__action">Anulează</button>
    <button class="toast__close" aria-label="Închide notificarea">×</button>
  </div>
</div>
```

- The answer to every action that changes data or a file, in place of `alert()` and `confirm()`: approve, discard, absence on/off, a demo or import loaded, an export downloaded, and every error.
- `.toasts`: up to three stacked, newest last, never over the middle of the grid. Above phone width a column 26rem wide at the bottom right, on the gutter, over the week's last day; every toast takes the column's width. On phones they span the bottom of the screen.
- `.toast`: dark (`#1f2a2c`), white text, `--radius-md`, a deep shadow. It closes by itself after 6s (10s for an error), never while the pointer or focus is on it, and slides up when it comes.
- `.toast__icon`: a teal (`--brand`) disc with ✓; red with ! on `.toast--error`, which is also `role="alert"`.
- `.toast__action`: text buttons in the icon's mint (`--brand-soft`). "Anulează" reverts the action, but only while nothing has changed since; otherwise a second toast says it can no longer be undone. Marking an absence also offers "Generează".

### Preferences

- `prefers-reduced-motion`: all transitions and animations are switched off: no shimmer, the counters show their final value at once, and changed cells, panel items and the hover card appear without their staggered entrance (which would otherwise still wait out its delays).
- `hover: hover`: the editing hover frames on grid cells only apply where the pointer can hover.
- `forced-colors`: red blocks keep a solid fill in system colours, and so does the chosen week in the week switch (`Highlight`); the absent-day mark in the toolbar stays a solid square and count badges get a frame; moved and conflict cells, moved entries and long waits in the child filter, and rejected editor cells get a visible outline, since high-contrast mode drops backgrounds and shadows. Highlighted cells get a 3px double outline in place of the blue frame.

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
- Don't use `--highlight` blue for anything but the picked child's cells and the picker.
