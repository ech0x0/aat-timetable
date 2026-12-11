# PLAN — Orar AAT (generator automat de orare)

## Product
Weekly therapy timetable planner for Asociația Autism Transilvania (Code & Cookies hackathon, Tema 2). A coordinator loads the usual week (from Excel or the built-in demo), edits constraints (red blocks, absences, child availability, compatibilities, groups), and clicks **Generează** to get a proposed week. Each session is marked **păstrată** (kept), **mutată** (moved, showing where from) or **neacoperită** (uncovered, with the reason). The coordinator approves, and the proposal becomes the new base week, which can be exported back to Excel.
Demo: load the demo week (3 therapists, 10 children), mark L. absent on Tuesday, generate, show kept/moved/uncovered with reasons, approve, export. Then repeat on a larger dataset.
All UI is in Romanian (see CLAUDE.md).

## Stack
Vite + React + TypeScript, fully client-side (no backend for now). `exceljs` for Excel import and export (it keeps cell fills, which the free SheetJS build cannot write). Vitest for the engine. Plain CSS, no component library. State lives in `localStorage`; the Excel file is how data moves between people.

## Structure
- `src/model/` shared types and the demo seed (demo sheet + a larger invented dataset)
- `src/engine/` pure TS: validation and generator, no React, unit-tested
- `src/excel/` import/export (original AAT layout + our own lossless format)
- `src/ui/` Excel-like grid, editors, proposal view
- `src/state/` app store and persistence

## Data model
Times are minutes since midnight in 30-minute steps. Days are 0–4 (Luni–Vineri).
- `Therapist { id, name, contractHours: 6|8, specialty, room }`. Caps come from the contract: 6 → 5h/day, 25h/week; 8 → 6.5h/day, 32.5h/week. These are limits, not goals.
- `Block { therapistId, day, start, end, kind: 'roșu'|'pauză'|'absent' }`. Defined by the user. Nothing may be placed on a block. An absence is a whole-day block.
- `Child { id, initials, availability: { day, start, end }[] }` (default Mon–Fri 08:00–18:30)
- `compat: { childId, therapistId }[]`. A child may only ever be placed with a compatible therapist.
- `groups: { allowed: childId[][], forbidden: childId[][] }`. A group session needs a therapist compatible with every member. Group time counts once toward the therapist's hours.
- `Session { id, day, start, end, therapistId, childIds: string[], note? }`
- `Week { sessions }` is the base week. A `Proposal` is `{ session, status: 'kept'|'moved'|'uncovered', from?: Session, reasons: ReasonCode[] }[]`.

## API contracts
- `validate(week, data): Violation[]` covers blocked time, therapist overlap, child overlap, child availability, compatibility, daily/weekly caps, forbidden groups and child gaps over 30 minutes.
- `generate(base, data): Proposal` keeps every base session that is still valid and re-places the invalid ones. It searches compatible therapists first on the same day, as close as possible to the child's other sessions (gap ≤ 30 min); if that fails, it tries other days, next to that day's sessions or anywhere within availability. It uses approved groups only as a last resort. Whatever can't be placed stays `uncovered`, with the reason codes of the constraints that blocked it. The function is deterministic.
- `importXlsx(file): { data, week, warnings[] }` reads either the original AAT layout ("Demo 10 copii" style: therapist blocks, pairs of day columns, `HH.MM-HH.MM Initials` text) or our export. From the AAT layout, compatibility is derived from the pairs seen in the week, and red cells with an explicit time become blocks; anything ambiguous goes into `warnings`.
- `exportXlsx(data, week): Blob` writes an "Orar" sheet in the AAT visual layout (red fills for blocks), plus data sheets (Terapeuți, Copii, Compatibilități, Grupuri, Blocaje) for a lossless round trip.
- Reason codes map to Romanian strings in the UI.

## Look and feel
Simple and clean, mimicking the original Excel. Therapist blocks are stacked vertically. The left column shows the name, contract and room. A green totals row shows hours per day against the cap. Under each day there is an hours column and a session column, aligned to 30-minute rows from 08:00 to 18:30. Red cells are blocks; the user clicks or drags to toggle them. In the proposal view, kept sessions are neutral, moved ones amber (with the original slot shown faintly), and uncovered ones are listed in a red panel with their reasons. A filter by child shows a child's day. Spreadsheet-style font, thin grid lines, no decoration.

## Milestones
1. **Base week view**: the demo seed renders in the Excel-like grid with correct per-day and per-week totals against the caps. *Done when:* opening the app shows the "Demo 10 copii" week as in the Excel, with the totals row.
2. **Generator**: mark a therapist absent on any day or toggle red cells, click Generează, see kept/moved/uncovered with reasons, then approve so it becomes the base week. *Done when:* L. absent on Tuesday produces a valid proposal (passing `validate`), moved sessions show their origin, uncovered ones explain why, and engine tests pass on the demo and larger datasets.
3. **Constraint editors**: edit therapists (contract, specialty), child availability, the compatibility matrix and groups (allowed/forbidden). Changes persist. *Done when:* setting A.S. to "only after 14:00" and generating leaves the impossible sessions uncovered, with a reason.
4. **Excel import/export**: import `docs/Date Demo Hackaton AAT.xlsx`, export, and re-import with nothing lost. *Done when:* the import reproduces the milestone 1 week (with warnings listed), and export → import gives an identical state.
5. **Larger data and polish**: a bigger invented dataset (e.g. 6 therapists, 20 children) selectable in the app, plus a child filter, an empty state and the demo flow. *Done when:* the full demo script runs on both datasets.

## File ownership
_(crew-architect)_

## Commands
_(crew-architect)_

## Deploy target
Local first (`npm run dev`, then `npm run build && npm run preview`). Later, the static build served from the user's Raspberry Pi behind their domain (nginx or Caddy); details at ship time.
