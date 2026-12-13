# PLAN — Orar AAT (generator automat de orare)

## Product
Weekly therapy timetable planner for Asociația Autism Transilvania (Code & Cookies hackathon, Tema 2). A coordinator loads the usual week (from Excel or the built-in demo), edits constraints (red blocks, absences, child availability, compatibilities, groups), and clicks **Generează** to get a proposed week. Each session is marked **păstrată** (kept), **mutată** (moved, showing where from) or **neacoperită** (uncovered, with the reason). The coordinator approves, and the proposal becomes the new base week, which can be exported back to Excel.
Demo: load the demo week (3 therapists, 10 children), mark L. absent on Tuesday, generate, show kept/moved/uncovered with reasons, approve, export. Then repeat on a larger dataset. For M8: mark L. and Ș. absent Monday–Thursday, Generează, show "De ce nu" and Plasează oricum.
All UI is in Romanian (see CLAUDE.md).
**Replanning principle (M6–M8):** an absence changes only what it breaks. **Generează** re-places the sessions that no longer fit and touches nothing else; improving the rest of the week (shorter waits, balanced hours, pauses, merged sessions) is a separate action, **Optimizează**, that the coordinator chooses. Families are called only about real changes, and children keep their therapist. Two weeks live side by side: **Săptămâna obișnuită** (the usual week, repeated every week) and **Săptămâna curentă** (this week: the usual week plus this week's absences and approved changes). A temporary absence never rewrites the usual week. Uncovered sessions say, per compatible therapist, why not, and offer the nearest slot that only bends a limit, with **Plasează oricum**.

## Stack
Vite + React + TypeScript, fully client-side (no backend for now). `exceljs` for Excel import and export (it keeps cell fills, which the free SheetJS build cannot write). Vitest for the engine. Plain CSS, no component library. State lives in `localStorage` and, when the app is served by `server/index.mjs` (node:http + node:sqlite, no dependencies), in a shared SQLite copy every browser on the local network loads; saves are versioned and a stale one is refused (409). The Excel file still moves data between people.

## Structure
- `src/model/` shared types and the demo seed (demo sheet + a larger invented dataset)
- `src/engine/` pure TS: validation and generator, no React, unit-tested
- `src/excel/` import/export (original AAT layout + our own lossless format)
- `src/ui/` Excel-like grid, editors, proposal view
- `src/state/` app store and persistence

## Data model
Times are minutes since midnight in 30-minute steps. Days are 0–4 (Luni–Vineri).
- `Therapist { id, name, contractHours: 6|8, specialty, room }`. Caps come from the contract: 6 → 5h/day, 25h/week; 8 → 6.5h/day, 32.5h/week. These are limits, not goals.
- `Block { therapistId, day, start, end, kind: 'roșu'|'pauză'|'absent' }`. Defined by the user. Nothing may be placed on a block. An absence is a whole-day block.  A `pauză` block is the only kind of pause (M9): drawn by the coordinator, never added, moved or removed by the app.
- `Child { id, initials, availability: { day, start, end }[], weeklyMinutes? }` (default Mon–Fri 08:00–18:30). `weeklyMinutes` is the therapy the child should get per week, set by the coordinator (the AAT sheets do not carry it); a week below it gets the `childHours` warning. It is a warning only: the generator never adds sessions.
- `compat: { childId, therapistId }[]`. A child may only ever be placed with a compatible therapist.
- `groups: { allowed: childId[][], forbidden: childId[][] }`. A group session needs a therapist compatible with every member. Group time counts once toward the therapist's hours.
- `Session { id, day, start, end, therapistId, childIds: string[], note? }`
- `AppState` (M7) adds `view: 'usual' | 'current'` and `current: { week, blocks, childAbsences, unplacedReasons } | null` (null: this week is the usual week). `data`, `week`, `unplacedReasons` stay the usual week's; therapists, children, compat and groups are shared by both weeks, blocks and pauses are per week. One lens maps the active view onto the `{ data, week, proposal, unplacedReasons }` shape the UI already uses, so existing actions work unchanged. Older saved states load with `view: 'usual', current: null`.
- `Week { sessions }` is the base week. A `Proposal` is `{ session, status: 'kept'|'moved'|'uncovered', from?: Session, reasons: ReasonCode[] }[]`.

## API contracts
- `validate(week, data): Violation[]` covers blocked time, therapist overlap, child overlap, child availability, compatibility, daily/weekly caps, forbidden groups and child gaps over 30 minutes.
- `generate(base, data): Proposal` keeps every base session that is still valid and re-places the invalid ones. It searches compatible therapists first on the same day, as close as possible to the child's other sessions (gap ≤ 30 min); if that fails, it tries other days, next to that day's sessions or anywhere within availability. It uses approved groups only as a last resort. Whatever can't be placed stays `uncovered`, with the reason codes of the constraints that blocked it. A re-placed session never leaves a child waiting over 30 minutes (the brief's rule): one that still does once the waits are shortened is `uncovered` with `childWait`. Then it shortens the children's waits: a non-pinned, non-group session may move (reason `shortenGap`) while that removes gaps over 30 minutes first, then any gap; same day, smallest shift and same therapist preferred, another day only where the children already come. Then it balances the load: a non-pinned, non-group session may go to another compatible therapist at the same day and time (reason `balance`) when that brings each therapist's minutes, per week and per day, closer to their share of the contract caps. (M9: there is no pause step; pauses are blocks.) The function is deterministic. The exact behaviour, step by step, is in `docs/generator-rules.md`.
- **M6:** `generate(base, data, { optimize = false } = {})`. Without `optimize` (Generează) every session that still fits is kept exactly as it is; only the re-placed ones go through the wait shortening, balancing and pause steps, and nothing is merged. With `optimize: true` (Optimizează) it behaves as described above.
- **Repair order and therapist continuity:** Generează searches the re-placed sessions together and prefers the same day and time with another compatible therapist, then another time that day, then another day. `generate(base, data, { optimize, keepTherapist = true })`: with `keepTherapist`, Optimizează never changes a session's therapist (no balance hand-overs; waits and pauses are fixed with the same therapist). The UI shows it as the checkbox "Păstrează terapeutul copilului", on by default. Generează never rebalances; when a child's daily maximum leaves room for only one session, the one with the child's usual therapist (most minutes together in the base week, then the earlier start) stays; a group that fits nowhere whole is split into individual sessions as a last resort (`groupSplit`). Quality scenarios live in `src/engine/quality.test.ts` and gate against regressions.
- **M8:** `explainUncovered(session, week: Session[], data): { therapists: { therapistId, reasons: ReasonCode[] }[], nearest?: { session: Session; bends: ReasonCode[] }, candidates: { session, bends }[] }` (`src/engine/explain.ts`). `therapists` lists each compatible therapist with the codes of their least-bad slot that day; `nearest` is the best slot in the week that breaks only bendable rules (`dailyCap`, `weeklyCap`, `childWait`), same day first, then the fewest and smallest overruns. Never past an absence, a block, an overlap, incompatibility or the child's availability. `candidates` holds up to 3 such slots (one per therapist and day, same day first; `nearest` is the first), each offered with its own Plasează oricum; one on another day says "altă zi".
- `importXlsx(file): { data, week, warnings[] }` reads either the original AAT layout ("Demo 10 copii" style: therapist blocks, pairs of day columns, `HH.MM-HH.MM Initials` text) or our export. From the AAT layout, compatibility is derived from the pairs seen in the week, and red cells with an explicit time become blocks; anything ambiguous goes into `warnings`. A therapist whose specialty says "secretariat" gets every slot without a session blocked (secretariat time is not free time), with a warning to unblock the slots where they may cover.
- `exportXlsx(data, week): Blob` writes an "Orar" sheet in the AAT visual layout (red fills for blocks), plus data sheets (Terapeuți, Copii, Compatibilități, Grupuri, Blocaje) for a lossless round trip.
- `exportChildTimetables(data, week): Blob` writes one sheet per child (day, start, end, therapist, room, note), sorted by day and time. Export only; it is not read back.
- `exportPersonTimetable(data, week, { kind, id }): Blob` writes one child's or one therapist's timetable on a single sheet, to send to that person alone. Export only.
- Reason codes map to Romanian strings in the UI.

## Look and feel
Simple and clean, mimicking the original Excel. Therapist blocks are stacked vertically. The left column shows the name, contract and room. A green totals row shows hours per day against the cap. Under each day there is an hours column and a session column, aligned to 30-minute rows from 08:00 to 18:30. Red cells are blocks. The user drags over free or red cells to select slots, then puts a child there (a pinned session, light purple, that Generează never moves) or blocks or unblocks them; clicking a session removes it or releases its pin. In the proposal view, kept sessions are neutral, moved ones amber (with the original slot shown faintly), and uncovered ones are listed in a red panel with their reasons. A filter by child shows a child's day. Spreadsheet-style font, thin grid lines, no decoration.
M6–M8: **Optimizează** is a secondary button beside Generează (its title explains it may move sessions anywhere in the week). A two-option switch **Săptămâna obișnuită | Săptămâna curentă** sits with the Orar/Date tabs; in the current week a one-line note says how it differs from the usual week, with **Revino la săptămâna obișnuită**. Marking an absence always goes to the current week (the view switches there). Each uncovered item lists "De ce nu" per compatible therapist in plain Romanian (e.g. "A.A.: ar lucra 7 h din 6,5 h marți") and, when there is one, "Cea mai apropiată variantă: marți 10:00–11:00 cu A.A." with **Plasează oricum**.

## Milestones
1. **Base week view**: the demo seed renders in the Excel-like grid with correct per-day and per-week totals against the caps. *Done when:* opening the app shows the "Demo 10 copii" week as in the Excel, with the totals row.
2. **Generator**: mark a therapist absent on any day or toggle red cells, click Generează, see kept/moved/uncovered with reasons, then approve so it becomes the base week. *Done when:* L. absent on Tuesday produces a valid proposal (passing `validate`), moved sessions show their origin, uncovered ones explain why, and engine tests pass on the demo and larger datasets.
3. **Constraint editors**: edit therapists (contract, specialty), child availability, the compatibility matrix and groups (allowed/forbidden). Changes persist. *Done when:* setting A.S. to "only after 14:00" and generating leaves the impossible sessions uncovered, with a reason.
4. **Excel import/export**: import `docs/Date Demo Hackaton AAT.xlsx`, export, and re-import with nothing lost. *Done when:* the import reproduces the milestone 1 week (with warnings listed), and export → import gives an identical state.
5. **Larger data and polish**: a bigger invented dataset (e.g. 6 therapists, 20 children) selectable in the app, plus a child filter, an empty state and the demo flow. *Done when:* the full demo script runs on both datasets.

6. **Minimal replanning**: Generează repairs only; Optimizează improves the whole week. *Done when:* on Demo mic with L. absent Tuesday, Generează moves only sessions L. had on Tuesday and keeps every other session exactly; Optimizează still shortens waits and balances as before; engine tests cover both.
7. **Usual week vs current week**: the view switch, absences in the current week only, Revino la săptămâna obișnuită. *Done when:* mark L. absent Tuesday, Generează, Aprobă; the current week shows the change while the usual week is untouched and has no absence; Revino brings the current week back to the usual one; reload keeps both; export writes the week on screen.
8. **Explained uncovered sessions**: per-therapist reasons and Plasează oricum. *Done when:* with A.S. available only after 14:00 on Demo mic, each uncovered A.S. session says why per compatible therapist, and Plasează oricum (when offered) places it pinned, with undo.
9. **Child limits, child absences, manual pauses**:
   - Each child gets an optional daily maximum (`dailyMaxMinutes`, column "Max./zi", same for every day). It is a hard limit: `validate` reports `childDailyCap`, and `generate` and `explainUncovered` never place past it (not bendable).
   - A child can be marked absent on one or more days, from the same absence picker as therapists (children in their own group). Like a therapist absence, it goes to the current week only. Generează re-places that day's sessions of the child on other days of the same week (`childAbsent`), the same therapist first, with all the usual rules; the ones that don't fit are Neplasate. In a group session the group keeps its slot, and the absent child's part is re-placed as an individual session.
   - Pauses are manual only: a pause is a `pauză` block drawn on the grid. Removed: flexible pauses (`data.pauses`, the toolbar pause button, the timeless "pauză" import, which becomes a warning), the `noPause` warning, the generator's pause step, and the automatic removal of unneeded pauses on approval. Older saves drop their flexible pauses on load.
   - Availability cells accept short input: "14-16" is stored and shown as 14.00-16.00. An hour from 1 to 6 means the afternoon ("4-6" is 16.00-18.00). Several intervals are separated by commas, and the cell's hint says so.
   *Done when:* on Demo mic, setting D.B. to max 2 h/day and A.S. absent Tuesday, then Generează, moves A.S.'s Tuesday sessions to other days, puts no child over their daily maximum, and passes `validate`; the pause button and noPause are gone; typing "8-12, 4-6" gives 08.00-12.00, 16.00-18.00; and export → import keeps the daily maximum and the child absences.
10. **Undo and redo**: "Anulează" and "Refă" buttons in the toolbar, plus Ctrl+Z and Ctrl+Y / Ctrl+Shift+Z (not while typing in a cell). Every state change is one step: Date tab edits, grid edits, absences, Generează, Optimizează, Aprobă, Renunță, Revino, the week switch, import and demo. History is the last 50 states, in memory only: a reload clears it, and so does a newer state loaded from the shared server. A new change after an undo clears the redo steps. The buttons are disabled when there is nothing to undo or redo, and their title names the step ("Anulează: absența lui L. marți"). The toast's Anulează keeps working.
   *Done when:* on Demo mic, mark L. absent Tuesday, Generează, Aprobă; three Anulează clicks bring back the original week, three Refă clicks bring back the approved one, and editing a child's availability then pressing Ctrl+Z restores it.
11. **Gentle Optimizează** (from the 12-persona review, `.crew/personas.md`):
   - Optimizează moves a session only to remove a child's wait over 30 minutes (shorter gaps are rest and stay). A move is at most 60 minutes from where the session was, on the same day, and stays in the same half of the day (starting before 13:00 or from 13:00 on). Re-placing broken sessions keeps the M6–M9 rules.
   - Each child has "Max. bloc" (`maxBlockMinutes`; when unset, the child's longest block in the base week, at least `MIN_DEFAULT_BLOCK` = 60 min, since AAT's own week has many 2–2.5 h blocks): the longest run of back-to-back therapy. Neither button ever creates a block longer than that (by merging, closing a gap, or re-placing); a block already in the week is left alone, and `validate` warns `childLongBlock` only against an explicit Max. bloc. Merging happens only within the cap.
   - Per-child approval: after Optimizează the panel lists each affected child with their changes, the gain ("așteptare: 1 h 30 → 0") and the largest shift, each with a checkbox (ticked by default). Children whose changes depend on each other share one checkbox. Aprobă applies only the ticked children (`applyAccepted`); everyone else stays exactly as before. Generează keeps all-or-nothing.
   - Contract: `changesByChild(base, proposal): ChildChange[]` and `applyAccepted(base, proposal, accepted: Set<childId>): Proposal` in `src/engine/accept.ts`; `applyAccepted` never returns a week with a hard violation.
   *Done when:* on Demo mic, Optimizează moves no session by more than 60 minutes or across 13:00, makes no child's block longer than their cap, and leaves Demo mare unchanged when no child waits over 30 minutes; unticking one child and pressing Aprobă keeps that child's sessions exactly as before while the others change, and the result passes `validate`.
12. **Make room and bigger fixes** (why some waits survived Optimizează: `.crew` analysis of Demo mic):
   - Optimizează may move one other session to make room for a fix that removes a wait over 30 minutes (reason `makeRoom`), by the same limits (≤ 60 min, same day, same half, same therapist when "Păstrează terapeutul copilului" is on, within Max. bloc), and only if no child then waits longer. The two children are linked in per-child approval. Demo mic: M.N. 10:00 → 9:00 with Ș. lets M.B. take 10:00–11:00 and 11:00–11:30 on Wednesday.
   - `gapFixes(week, data): GapFix[]` (`src/engine/gaps.ts`): for each wait over 30 minutes still in the week, the smallest fix (one or two sessions moved) that keeps every hard rule and Max. bloc but may move more than an hour, cross 13:00, or go to another day the child already comes (`bends`). Smallest: fewest bends, then fewest minutes moved.
   - In Avertismente, each such wait shows the fix in words ("mută 14:30–16:00 la 12:30–14:00, cu 2 h mai devreme") with **Mută oricum**; it applies the moves as pinned sessions in one undo step. Only when no proposal is open.
   *Done when:* on Demo mic, Optimizează leaves no wait over 30 minutes on M.B.'s Wednesday, links M.B. and M.N.; the remaining D.C. Thursday wait offers a fix with its bends, and Mută oricum applies it, passes `validate` without that warning, and one Anulează reverts it.
13. **Portable release**: `npm run package` builds `release/orar-aat-windows-x64.zip`, `release/orar-aat-linux-x64.tar.gz` and `release/orar-aat-linux-arm64.tar.gz`. Each holds the official Node runtime (pinned version, checksum-verified), `server/index.mjs`, `dist/`, a launcher (`Pornește Orar AAT.bat` / `porneste-orar-aat.sh`) and a short `CITEȘTE-MĂ.txt`. Unpack, double-click: the server starts on port 5173 in a visible window, the browser opens http://localhost:5173, closing the window stops it. Data lives in `date/orar.db` next to the launcher. Same network rules as the Pi (no password: local network only). No service, no installer, no admin rights.
   *Done when:* the Linux x64 package, unpacked in a fresh folder, starts with its launcher and serves the app and `/api/state` on localhost:5173; the Windows package does the same under Wine; a second launch while running just opens the browser.
14. **Echilibrează**: a third button beside Optimizează. Target: every therapist near the same share of their contract cap, and each therapist's days within about an hour of each other. `balanceWeek(base, data): Proposal` (`src/engine/balance.ts`) tries, in order: (1) another compatible therapist who already works with the child that week, same day and time (`balance`); (2) the same therapist on another day the child already comes, start within 60 minutes (`balanceDay`); (3) any compatible therapist, same day and time (`balance`). The compatibility list is the only requirement; a familiar therapist is a preference. Every hard rule holds (caps, blocks, availability, Max./zi, Max. bloc), no child waits longer, pins and groups stay. A move is made only if it lowers the imbalance. The proposal is approved per child (M11); the results bar shows each therapist's share and day spread before → after.
   *Done when:* on Demo mic, Echilibrează brings the therapists' shares (today A.A. 43%, L. 56%, Ș. 75%) within 15 points of each other and no therapist's days more than 2 h apart, with no new hard violation and no child waiting longer; unticking a child keeps their sessions; Demo mare either improves or the report explains why not.

## File ownership
Each path is owned by exactly one task. Only the owner edits it; anything needed from a file you don't own goes to the owner (or crew-lead for shared files). Task tests live next to the code they test.

| Task | Owns |
|---|---|
| **M1 Base week view** (builder) | `src/ui/grid/**`, `src/engine/totals.ts`, `src/engine/totals.test.ts` |
| **M2 Generator** (builder) | `src/engine/validate.ts`, `src/engine/generate.ts`, `src/engine/validate.test.ts`, `src/engine/generate.test.ts`, `src/ui/proposal/**`, `src/ui/toolbar/**`, `src/ui/reasons.ts`, `src/state/**` |
| **M3 Constraint editors** (builder) | `src/ui/editors/**` |
| **M4 Excel import/export** (builder) | `src/excel/**` |
| **M5 Larger data and polish** (builder) | `src/model/demoLarge.ts`, `src/ui/filter/**`, `src/ui/empty/**` |
| **M6 Minimal replanning** (builder) | `src/engine/generate.ts`, `src/engine/generate.test.ts`, `src/state/**`, `src/ui/toolbar/**` |
| **M7 Usual/current week** (builder) | `src/state/**`, `src/ui/proposal/**`, `src/ui/toolbar/**` |
| **M8 Explained uncovered** (builder) | `src/engine/explain.ts`, `src/engine/explain.test.ts`, `src/engine/index.ts`, `src/ui/proposal/**`, `src/ui/reasons.ts`, `src/state/**` |
| **M9 Engine** (builder) | `src/engine/**` |
| **M9 State and UI** (builder) | `src/state/**`, `src/ui/toolbar/**`, `src/ui/proposal/**`, `src/ui/results/**`, `src/ui/grid/**` |
| **M9 Editors and Excel** (builder) | `src/ui/editors/**`, `src/excel/**`, `src/model/demo.ts` (pauses only) |
| **M10 Undo and redo** (builder) | `src/state/**`, `src/ui/toolbar/**`, `src/ui/proposal/index.tsx` (wiring only) |
| **M11 Engine** (builder) | `src/engine/**` |
| **M11 Approval UI** (builder) | `src/ui/proposal/**`, `src/ui/results/**`, `src/state/**` |
| **M11 Editors and Excel** (builder) | `src/ui/editors/**`, `src/excel/**` |
| **M12 Engine** (builder) | `src/engine/**`, `docs/generator-rules.md` |
| **M12 Warnings UI** (builder) | `src/ui/proposal/**`, `src/state/**` |
| **M13 Portable release** (builder) | `scripts/**`, `server/index.mjs`, `.gitignore` (release/ line only) |
| **M14 Engine** (builder) | `src/engine/**`, `docs/generator-rules.md` |
| **M14 UI** (builder) | `src/ui/toolbar/**`, `src/state/**`, `src/ui/results/**`, `src/ui/proposal/**` |
| **Styling, all milestones** (crew-designer) | `src/ui/theme.css`, `DESIGN.md` |
| **Shared** (crew-lead) | `src/model/types.ts`, `src/model/constants.ts`, `src/model/demo.ts`, `src/model/index.ts`, `src/ui/App.tsx`, `src/main.tsx`, `index.html`, `public/**`, `package.json`, `package-lock.json`, `tsconfig*.json`, `vite.config.ts`, `PLAN.md`, `CLAUDE.md`, `.gitignore`, `README.md` |

Notes:
- Builders write markup only (class names, no inline styling beyond what a grid needs, such as a row position); all CSS goes in `theme.css`. Designer and builder agree on class names through `DESIGN.md`.
- `src/ui/App.tsx` is the one place that mounts each task's root component; crew-lead wires it when a task lands (each task exports a single root component from its folder `index.tsx`).
- `src/engine/totals.ts` (per-day and per-week minutes against the caps) is a pure helper that M2's `validate` may import.

## Commands
- Install: `npm install`
- Run (dev server): `npm run dev`; open http://localhost:5173
- Typecheck: `npm run typecheck`
- Test: `npm test` (Vitest, single run)
- Build: `npm run build` (typecheck + production bundle in `dist/`)
- Preview the build: `npm run preview`

Note: the async `importXlsx`/`exportXlsx` signatures return Promises (exceljs is async).

## Deploy target
Any Linux or Windows machine: the portable release (M13), unpack and double-click.
Local first (`npm run dev`, then `npm run build && npm start`). On the user's Raspberry Pi: `deploy/install-void.sh` runs `server/index.mjs` under runit; with a password (HTTP Basic, lockout after 10 failures) it is reachable from the internet, without one only from the local network.
