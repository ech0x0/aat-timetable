# Manual sessions Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The coordinator selects slots in the Orar grid, puts a child there as a pinned session that Generează never moves, sees pinned sessions in their own colour, and can remove any session or release a pinned one.

**Architecture:** One optional field, `Session.pinned?: true`, carried by the existing week through generate, approve, localStorage and the own Excel export. Pure week/data edits live in `src/state/store.ts` and are wired as undoable actions in `useAppState`. The grid gets a selection gesture and one modal edit dialog (new `src/ui/grid/EditDialog.tsx`); every edit answers with the existing toast + Anulează.

**Tech Stack:** React 19, TypeScript 7, Vite 8, Vitest 5 (no DOM test library: UI tests use `renderToStaticMarkup`), ExcelJS.

**Spec:** `docs/superpowers/specs/2026-12-12-manual-sessions-design.md`

## Global Constraints

- Every user-visible string in Romanian with diacritics (ă, â, î, ș, ț); identifiers and comments in English (CLAUDE.md).
- `generate()` stays deterministic; all existing tests keep passing (`npm test`, `npm run typecheck`).
- Stored state and Excel files from before this change (no `pinned`, no "Fixată" column) still load.
- Pinned colour: fill `#d9d2e9`, line `#674ea7` (tokens `--pinned`, `--pinned-line`). Legend label: "Fixată manual".
- Editing only in the base week: while a proposal is open the grid gets no edit callbacks.
- No new dependencies.

## Review Focus

1. A drag that leaves the column, the table or the window, or ends with the pointer released outside the grid: the selection ends cleanly (no stuck highlight) and covers only the rows of the starting column it passed. Pinned in Task 5 by the pure `extendSelection` tests; check by hand in Task 6.
2. A touch tap on a phone (one day shown) opens the dialog for one slot, and a vertical swipe still scrolls the page instead of selecting. Check by hand in Task 6.
3. Two pinned sessions overlapping each other or a red block: both stay, both are marked, and no generated session is placed over them. Test in Task 1.
4. State or Excel from an older build with no pin data loads unchanged; `pinned: false` or `pinned: "da"` in stored JSON is rejected as corrupt. Tests in Tasks 2 and 3.
5. Undo from the toast after add, remove, release, block and unblock restores the exact previous week and data; after a later change it says it can no longer undo. Uses the existing `undoable` hook, so this is checked by hand in Task 6.

---

### Task 1: Pinned sessions in the model and the generator

**Files:**
- Modify: `src/model/types.ts` (interface `Session`)
- Modify: `src/engine/generate.ts` (`generate`)
- Test: `src/engine/generate.test.ts`

**Interfaces:**
- Produces: `Session.pinned?: true` (absent = not pinned). `generate(base, data)` signature unchanged.

- [ ] **Step 1: Write the failing tests** in a new `describe('pinned sessions')` block in `src/engine/generate.test.ts`:

```ts
it('keeps a pinned session in place even when it breaks a rule, and moves the others around it', () => {
  const first0 = demoWeek.sessions[0]
  const [first, second] = demoWeek.sessions.filter((s) => s.therapistId === first0.therapistId && s.day === first0.day)
  // Pin a copy of `second` over `first`'s slot: an overlap the generator must not resolve by moving the pin.
  const pin: Session = { ...second, id: 'pin', start: first.start, end: first.start + (second.end - second.start), pinned: true }
  const base: Week = { sessions: [first, pin, ...demoWeek.sessions.filter((s) => s !== first && s !== second)] }
  const p = generate(base, demoData)
  expect(p[1]).toEqual({ session: pin, status: 'kept', reasons: [] })
  expect(p[0].status).not.toBe('kept') // `first` clashed with the pin, so it moved or is uncovered
  expect(generate(base, demoData)).toEqual(p)
})

it('keeps two pinned sessions that overlap each other and places nothing generated over them', () => {
  // Two pins for different children on one therapist's slot, plus a red block under them.
  // Expect both 'kept'; every non-pinned kept or moved session avoids their interval for that therapist.
})
```

Fill the second test with a therapist/day from `demoData` and assert the two statements in its comment.

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run src/engine/generate.test.ts`
Expected: FAIL (type error on `pinned`, or `p[1].status` is `'moved'`).

- [ ] **Step 3: Add `pinned?: true` to `Session` (with a doc comment: "Placed by hand; generate() never moves it") and change `generate`**

Before the greedy keep loop, push every `base.sessions` item with `pinned` into `placed` and `items` as `{ session: s, status: 'kept', reasons: [] }` with no rule check; the keep loop then skips pinned sessions. Update the function's doc comment to say so. Output order stays `[...base.sessions, ...unplaced]`.

- [ ] **Step 4: Run to verify they pass, plus the whole suite**

Run: `npx vitest run && npm run typecheck`
Expected: all pass.

- [ ] **Step 5: Commit** — `git commit -m "Generator keeps pinned sessions in place"`

---

### Task 2: Week and data edits, saved state, undoable actions

**Files:**
- Modify: `src/state/store.ts` (new pure functions; remove `toggleSlot`)
- Modify: `src/state/useAppState.ts` (actions)
- Modify: `src/ui/editors/edits.ts` (`pruneWeek`)
- Modify: `src/excel/shape.ts` (`isSession`)
- Test: `src/state/store.test.ts`, `src/ui/editors/edits.test.ts`

**Interfaces:**
- Consumes: `Session.pinned` (Task 1); `uniqueId(base, taken, fallback)` from `src/excel/util.ts`.
- Produces (all in `src/state/store.ts`, exported from `src/state/index.ts` like the others):
  - `type NewSession = Pick<Session, 'day' | 'start' | 'end' | 'therapistId' | 'childIds'>`
  - `addSession(week: Week, s: NewSession): { week: Week; session: Session }` — fresh id from `uniqueId('m', <ids of sessions and unplaced>, 'm')`, `pinned: true`, appended to `week.sessions`.
  - `removeSession(week: Week, id: string): Week` — from `sessions` (and `unplaced`, harmless).
  - `unpin(week: Week, id: string): Week` — same session without the `pinned` key.
  - `releaseDay(week: Week, therapistId: string, day: Day): Week` — unpins that therapist's sessions on that day; returns `week` itself when none are pinned.
  - `setBlocked(data: PlannerData, therapistId: string, day: Day, start: Minutes, end: Minutes, blocked: boolean): PlannerData` — removes the range from every red (`'roșu'`) block of that therapist and day (splitting blocks, like `toggleSlot` did), then, when `blocked`, adds one red block `start..end`. Pauses and absences are untouched. Replaces `toggleSlot`.
- `useAppState()` gains, all through `undoable`, all setting `proposal: null`: `addSession(s: NewSession): Session`, `removeSession(id: string)`, `unpin(id: string)`, `setBlocked(therapistId, day, start, end, blocked)`. `toggleSlot` is removed. `toggleAbsent` also applies `releaseDay` to the week when it turns an absence **on**.

- [ ] **Step 1: Write the failing tests**

In `src/state/store.test.ts`, replace the `toggleSlot` test with `setBlocked` tests and add:

```ts
it('adds a pinned session with a fresh id, removes it, and unpins it', () => {
  const { week, session } = addSession(demoWeek, { day: 2, start: hm(9), end: hm(10), therapistId: 'aa', childIds: [demoData.children[0].id] })
  expect(session).toMatchObject({ pinned: true, day: 2, start: hm(9) })
  expect(demoWeek.sessions.some((s) => s.id === session.id)).toBe(false)
  expect(week.sessions.at(-1)).toBe(session)
  expect('pinned' in unpin(week, session.id).sessions.at(-1)!).toBe(false)
  expect(removeSession(week, session.id).sessions).toEqual(demoWeek.sessions)
})

it('setBlocked splits red blocks to clear a range and adds one block to set it', () => {
  // base: 'aa' Monday red 9.00-10.30 (as the old toggleSlot test)
  // setBlocked(base,'aa',0,hm(9,30),hm(10),false) -> red [9.00-9.30],[10.00-10.30]
  // setBlocked(base,'aa',0,hm(10),hm(11),true)    -> red covers 9.00-11.00 with no duplicate slot
  // a 'pauză' block in the range is kept in both cases
})

it('releases the pins of a therapist on a day', () => {
  // two pinned sessions: 'aa' Tuesday and 'aa' Wednesday; releaseDay(week,'aa',1) unpins only Tuesday's
  // releaseDay on a week with no pins returns the same object
})
```

In the `loadState` tests: a stored session with `pinned: true` loads; one with `pinned: false` or `pinned: 'da'` gives `CORRUPT_WARNING`.

In `src/ui/editors/edits.test.ts`: `pruneWeek` after removing a therapist moves their pinned session to `unplaced` **without** `pinned`.

- [ ] **Step 2: Run to verify they fail**

Run: `npx vitest run src/state src/ui/editors`
Expected: FAIL (missing exports).

- [ ] **Step 3: Implement the functions above, `isSession` (`pinned` must be absent or `true`) and `pruneWeek` (drop `pinned` on sessions it moves to `unplaced`)**

- [ ] **Step 4: Wire `useAppState`** as listed in Interfaces. `addSession` returns the created session (compute it before `undoable`, so the caller can name it in its toast).

- [ ] **Step 5: Run everything**

Run: `npx vitest run && npm run typecheck`
Expected: typecheck fails only in `src/ui/proposal/index.tsx` (`app.toggleSlot` is gone). Delete the `onSlotClick` prop at that call site; Task 5 brings editing back. Re-run: all pass.

- [ ] **Step 6: Commit** — `git commit -m "Store: add, remove, unpin sessions; setBlocked; release pins on absence"`

---

### Task 3: Pin in the own Excel export and import

**Files:**
- Modify: `src/excel/export.ts` (`HEAD.sessions`, `sessionRow` in `writeWorkbook`)
- Modify: `src/excel/own.ts` (`importOwn` sessions reader; `mergeOrar`)
- Test: `src/excel/excel.test.ts`

**Interfaces:**
- Consumes: `Session.pinned`.
- Decided here: the Orar sheet gets no purple fill for pinned cells (the AAT reader interprets fills; the data sheets carry the pin).
- Produces: Ședințe and Neplasate sheets gain an 8th column, header `Fixată`, value `da` or empty. Import: `da` (case- and diacritic-insensitive via `norm`) → `pinned: true`; anything else → no key. The reader already reads 8 columns.

- [ ] **Step 1: Write the failing tests**

```ts
it('round-trips pinned sessions', async () => {
  const week = { sessions: demoWeek.sessions.map((s, i) => (i === 0 ? { ...s, pinned: true as const } : s)) }
  const back = await roundTrip(demoData, week)
  expect(back.week.sessions[0].pinned).toBe(true)
  expect(back.week.sessions.slice(1).every((s) => !('pinned' in s))).toBe(true)
})

it('imports an own export without the Fixată column (older file)', async () => {
  // export, then delete column 8 of the Ședințe sheet with ExcelJS, re-import: no session pinned, no warning added
})

it('mergeOrar keeps the pin of a session whose id is reused', async () => {
  // full = own export with sessions[0] pinned; orar = importXlsx(same buffer, 'Orar'); mergeOrar(full, orar)
  // -> the session with sessions[0].id is still pinned
})
```

- [ ] **Step 2: Run to verify they fail** — `npx vitest run src/excel` → FAIL.

- [ ] **Step 3: Implement** the column in `HEAD.sessions` and `sessionRow`, the reader, and in `mergeOrar` copy `pinned: true` onto a merged session when the data-sheet session whose id it reused was pinned.

- [ ] **Step 4: Run** — `npx vitest run && npm run typecheck` → all pass.

- [ ] **Step 5: Commit** — `git commit -m "Excel: Fixată column keeps pins through export and import"`

---

### Task 4: Show pinned sessions (colour, legend, hover card, rule mark)

**Files:**
- Modify: `src/ui/grid/layout.ts` (new `pinnedProblems`)
- Modify: `src/ui/grid/index.tsx` (session cell rendering, `statusProps`)
- Modify: `src/ui/grid/HoverCard.tsx` (`CardInfo.status`, `STATUS_LABEL`)
- Modify: `src/ui/legend/index.tsx`, `src/ui/theme.css`, `DESIGN.md` (colour tokens and legend sections)
- Test: `src/ui/grid/layout.test.ts`, a new `src/ui/grid/grid.test.tsx`

**Interfaces:**
- Consumes: `Session.pinned`; `validate`, `isHard`, `CODE_ORDER` from `src/engine/validate.ts`.
- Produces: `pinnedProblems(week: Week, data: PlannerData): Map<string, ReasonCode[]>` — for each pinned session in `week` with hard violations, its unique hard codes in `CODE_ORDER` order (pass `shownWeek(week, proposal)` from the grid). `CardInfo.status` gains `'pinned'`, label `'Fixată manual'`.

- [ ] **Step 1: Write the failing tests**

`layout.test.ts`: a pinned session placed on a red slot of `'aa'` gives `pinnedProblems(...).get(id)` = `['blocked']`; a pinned session with no problem is absent from the map; an unpinned broken session is absent.

`grid.test.tsx` with `renderToStaticMarkup(<Grid data={demoData} week={week} />)`:
- a pinned session's cell has class `tt-session--pinned` and contains `, fixată` (sr-only);
- a pinned session with a problem contains `tt-session__warn` and the sr-only text `, încalcă reguli`;
- `renderToStaticMarkup(<Legend hasProposal={false} />)` contains `Fixată manual`.

- [ ] **Step 2: Run to verify they fail** — `npx vitest run src/ui` → FAIL.

- [ ] **Step 3: Implement**
  - Grid: compute `pinnedProblems` once in `Grid` and pass it down. A session cell of a pinned session gets `tt-session--pinned` (with or without a proposal; in a proposal a pinned item is `kept`), the sr-only `, fixată`, and when it has problems a `<span className="tt-session__warn" aria-hidden="true">!</span>` plus sr-only `, încalcă reguli`. Its hover card uses status `'pinned'` and `reasons` = its problems. In `statusProps`, `'pinned'` counts as `'kept'` for the status focus.
  - CSS: tokens `--pinned: #d9d2e9; --pinned-line: #674ea7;` next to `--moved`; `.tt-session--pinned { background: var(--pinned); box-shadow: inset 0 0 0 1px var(--pinned-line); }` plus the `--highlight` combination like `.tt-session--moved.tt-session--highlight`; `.tt-session__warn`: small round badge, `--uncovered-line` background, white bold "!", top-right of the cell; `.legend__swatch--pinned`.
  - Legend: `['pinned', 'Fixată manual']` in `ALWAYS`, before the blocked entry.
  - DESIGN.md: the new tokens, the pinned cell, the warn badge, the legend entry.

- [ ] **Step 4: Run** — `npx vitest run && npm run typecheck` → all pass.

- [ ] **Step 5: Commit** — `git commit -m "Grid: pinned sessions in purple with a rule-break mark; legend entry"`

---

### Task 5: Select, add, remove, release, block in the grid

**Files:**
- Create: `src/ui/grid/EditDialog.tsx`
- Modify: `src/ui/grid/layout.ts` (new `freeRun`, `extendSelection`)
- Modify: `src/ui/grid/index.tsx` (props, selection gesture, cell handlers, dialog)
- Modify: `src/ui/proposal/index.tsx` (pass `edit` only without a proposal; toasts)
- Modify: `src/ui/theme.css`, `DESIGN.md` (selection, dialog, grid interaction text)
- Test: `src/ui/grid/layout.test.ts`, `src/ui/grid/grid.test.tsx`

**Interfaces:**
- Consumes: `NewSession`, `useAppState().addSession/removeSession/unpin/setBlocked` (Task 2); `hardCodes`, `context` from `src/engine/validate.ts`; `REASONS`, `REASON_TAGS` from `src/ui/reasons`; `ShowToast` and the Planner's `withUndo`.
- Produces:
  - In `layout.ts`: `freeRun(cells: Cell[], row: number): { first: number; last: number } | null` — the run of consecutive `'empty'` / `'roșu'` rows around `row` in a column's cells (after the paint-mode split of red cells into single rows); `null` when `row` is not free. `extendSelection(run: { first: number; last: number }, anchor: number, row: number): { from: number; to: number }` — `from..to` between anchor and `row`, clamped to `run`, `from <= to`.
  - In `index.tsx`: `export interface GridEdit { addSession: (s: NewSession) => void; removeSession: (s: Session) => void; unpin: (s: Session) => void; setBlocked: (therapistId: string, day: Day, start: Minutes, end: Minutes, blocked: boolean) => void }` and prop `edit?: GridEdit` replacing `onSlotClick`. `tt--paint` stays the table class when `edit` is set.
  - `EditDialog` props: `{ data: PlannerData; week: Week; target: { kind: 'slots'; therapistId: string; day: Day; start: Minutes; end: Minutes; maxEnd: Minutes; hasRed: boolean } | { kind: 'session'; session: Session }; edit: GridEdit; onClose: () => void }`.

Decided here (spec leaves component structure to the builder): the "popover" is a modal `<dialog>` opened with `showModal()`, styled with the existing `.import-dialog` rules (add `className="import-dialog edit-dialog"`), because it already gives focus trapping, Escape and a backdrop on phones. The rule warning is a second view inside the same dialog, not a second modal.

- [ ] **Step 1: Write the failing tests**

`layout.test.ts`:
```ts
it('freeRun spans empty and red rows and stops at sessions and pauses', () => {
  const cells = splitRed(dayColumn('l', 0, demoWeek, demoData)) // L. Monday: red rows 0-3, empty 4-5, session at 6
  expect(freeRun(cells, 1)).toEqual({ first: 0, last: 5 })
  expect(freeRun(cells, 6)).toBeNull()
})
it('extendSelection clamps to the run and orders the ends', () => {
  expect(extendSelection({ first: 0, last: 5 }, 3, 9)).toEqual({ from: 3, to: 5 })
  expect(extendSelection({ first: 0, last: 5 }, 3, 1)).toEqual({ from: 1, to: 3 })
})
```
(`splitRed` is the paint-mode split currently inline in `TherapistBlock`; move it to `layout.ts` as an export so the grid and the test share it.)

`grid.test.tsx`: with `edit` set, a free cell renders `tabIndex="0"` and the sr-only `liber`; without `edit` it does not. `renderToStaticMarkup(<EditDialog … target={{ kind: 'session', session: pinned }} />)` contains `Elimină ședința` and `Eliberează`; for an unpinned session it has no `Eliberează`. For a slots target with `hasRed: true` it contains `Deblochează`, otherwise `Marchează blocat`.

- [ ] **Step 2: Run to verify they fail** — `npx vitest run src/ui/grid` → FAIL.

- [ ] **Step 3: Implement `freeRun`, `extendSelection`, `splitRed` in `layout.ts`.**

- [ ] **Step 4: Implement the selection gesture in `TherapistBlock`**
  - `pointerdown` (primary button) on a free cell: record anchor (therapist, day, row) and its `freeRun`; `setPointerCapture` is not used (cells change under the pointer). Mouse/pen only extend: `pointerenter` on a cell of the same therapist and day calls `extendSelection`. A `pointerup` listener on `window`, added on pointerdown and removed on first fire, ends the gesture and opens the dialog; `pointercancel` drops it. Touch (`pointerType === 'touch'`) never extends, so swiping still scrolls; a tap opens the dialog for one row.
  - Enter or Space on a focused free cell opens the dialog for that one row.
  - While dragging, selected cells get `tt-session--selected` (`background: var(--selection); box-shadow: inset 0 0 0 2px var(--accent)`).
  - Clicking (or Enter/Space on) a session cell opens the dialog for that session; session cells get `tabIndex={0}` when `edit` is set.
  - `maxEnd = DAY_START + (run.last + 1) * STEP`; `hasRed` = any `'roșu'` row in `from..to`.

- [ ] **Step 5: Implement `EditDialog`** (all copy exact):
  - Slots view: heading `{therapist name}, {day name} {sheetTime(start)}`; label `Copil` + select of all children by initials (placeholder option `— alegeți un copil —`), compatible children with this therapist first; label `Până la` + select of end times `start + STEP … maxEnd`, preset to the selection's end; buttons `Adaugă ședința` (primary, disabled until a child is picked), `Marchează blocat` or `Deblochează` (applies to `start..selected end`), `Închide`.
  - On `Adaugă ședința`: `codes = hardCodes(candidate, week.sessions, context(data))`. Empty → `edit.addSession`, close. Otherwise switch to the warning view: heading `Ședința încalcă reguli`, text `Ședința se poate adăuga, dar încalcă:`, one `<li>` per code as `<span class="chip">{REASON_TAGS[c]}</span> {REASONS[c]}`, buttons `Anulează` (focused; back to the slots view) and `Continuă` (adds, closes).
  - Session view: heading = the cell text and therapist; `Elimină ședința` (`btn--danger`), `Eliberează` for a pinned session, `Închide`.

- [ ] **Step 6: Wire in `Planner`** — `edit` only when `!proposal`. Each callback calls the `app` action then `withUndo(show, text)` with:
  - add: `Ședință adăugată și fixată: {Day} {9.00}-{10.00} {initials} ({therapist}).`
  - remove: `Ședință eliminată: …` (same slot text)
  - release: `Ședință eliberată: … Generează o poate muta.`
  - block / unblock: `Interval blocat: {therapist}, {day} {9.00}-{10.00}.` / `Interval deblocat: …`

- [ ] **Step 7: Run** — `npx vitest run && npm run typecheck` → all pass.

- [ ] **Step 8: DESIGN.md**: replace the paint-mode text (click toggles red) with the selection + dialog description; document `.tt-session--selected` and `.edit-dialog`.

- [ ] **Step 9: Commit** — `git commit -m "Grid: select slots to add a pinned session, block or unblock; remove or release a session"`

---

### Task 6: Check it in the browser

**Files:** none unless a defect is found (fix it in the owning task's files, with a test when it is logic).

- [ ] **Step 1:** `npm run dev`, open the app at 1440px and at 390px wide.
- [ ] **Step 2:** Walk the Review Focus list: drag inside a column and out of it and off the window; tap and swipe on the phone width (device emulation); pin two sessions over each other and over a red slot, Generează, check both stay purple with the "!" and nothing generated lands on them; Anulează from each toast, and after a later change.
- [ ] **Step 3:** Mark a therapist absent on a day with a pinned session: the pin is gone (white), Generează moves it.
- [ ] **Step 4:** Export Excel, re-import: pins survive. Reload the page: pins survive.
- [ ] **Step 5:** `npm run build` passes. Commit any fixes.
