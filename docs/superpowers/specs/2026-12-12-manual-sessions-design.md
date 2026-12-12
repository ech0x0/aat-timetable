# Manual sessions: place by hand, pin, release

Date: 2026-12-12. Status: approved 2026-12-12; updated after PR #2 (toasts with undo).

## Intent

The coordinator knows things the generator does not (a parent's request, a room swap agreed in the hallway).
They need to fix those sessions by hand in the Orar grid and have **Generează** plan everything else around
them, never moving them. A hand-placed session must be visibly different from generated ones, and the
coordinator must be able to release it so the generator may move it again later. They also need to delete a
generated session that should not be there.

## Goals

1. In the base-week grid, select a range of 30-minute slots in one therapist's column on one day, pick a
   child, and add a session there. It is **pinned** (marked as manually placed).
2. If the new session breaks a hard rule, show a warning naming the rules, with **Anulează** / **Continuă**.
   Continuă adds it anyway.
3. `generate()` keeps every pinned session exactly where it is, even if it breaks a rule, and plans all other
   sessions around it.
4. Pinned sessions have their own colour in the grid and a legend entry.
5. Clicking a session offers **Elimină ședința** (any session) and, for a pinned one, **Eliberează** (drop the
   pin; the session stays, loses the colour, and the generator may move it from now on).
6. The pin survives approving a proposal, reloading the page (localStorage) and our own Excel export/import.

## Non-goals

- Editing while a proposal is open: the grid stays read-only then (approve or discard first), the same as
  data edits today drop the proposal.
- Moving or resizing an existing session in place (delete it and add it again).
- Pinning an existing generated session without re-adding it.
- Groups by hand: a selection covers free or red slots only and stops at an existing session, so a second
  child cannot be put into an occupied slot. (The grid shows one session per slot today; showing two would
  mean reworking the table layout.) *Builder-check call.*
- Removing sessions from the Neplasate panel: they are not in the grid and are not generated placements.
  *Builder-check call.*

## Anti-goals

- A pinned session silently moved or dropped by Generează, Aprobă, reload or Excel round trip.
- A click that used to toggle a red block now doing something surprising with no way to still block time.
- Any non-Romanian text in the UI.

## Constraints

- All UI text in Romanian with diacritics (CLAUDE.md).
- `generate()` stays deterministic; existing tests keep passing.
- Stored state from older builds (no `pinned` field) still loads.
- Excel files exported before this change still import.
- Phones show one day at a time and have no hover; touch must work.

## Approaches considered

- **A. `pinned` flag on `Session` (chosen by the user).** One optional field travels with the session
  through approve, localStorage and Excel. The generator reads it directly.
- B. A separate list of pinned ids in app state. Every reader of sessions must consult it; easy to get out
  of step, and lost on Excel export unless written to an extra sheet.
- C. Pinned sessions stored as reserved blocks in `PlannerData`. Reuses block handling in the generator but
  makes one session live in two places and needs special cases for totals, removal and Excel.

## Design (decided)

### Model
`Session` gets `pinned?: true`. Absent means not pinned. New sessions get a fresh unique id.

### Generator
In `generate(base, data)`: pinned sessions from `base.sessions` go into `placed` first, each as a `kept` item,
without any rule check. Then the existing greedy pass runs over the non-pinned sessions and `unplaced`, so
anything clashing with a pinned session is moved or reported uncovered. Output order stays the base order.
Hard-rule problems of pinned sessions are not shown by today's panels (they list only soft codes), so the
grid shows them on the cell itself: a small warning mark in the pinned cell, and the broken rules
(`REASON_TAGS`/`REASONS`) listed in its hover card and session popover. *Builder-check call.*

### Data edits that touch pinned sessions
- **Therapist deleted:** `pruneWeek` moves their sessions to `week.unplaced`; the pin is dropped there, since
  there is no slot left to keep. *Builder-check call.*
- **Therapist marked absent on a pinned session's day:** marking the absence releases (unpins) that
  therapist's sessions on that day, so the next Generează moves them. Removing the absence does not re-pin.
  *User's decision.*

### Grid interaction (base week only, no proposal open)
- **Select:** press on a free or red cell and drag up/down within the same therapist and day; release opens a
  popover anchored to the selection. A tap/click or Enter/Space on a single cell selects that one slot.
  Selection never crosses into another therapist or day, and stops at the first session cell.
- **Popover for a selection:** heading with therapist, day and start time; an end-time select ("Până la")
  prefilled from the selection, so keyboard and touch users can lengthen it without dragging; a child select
  (all children, compatible ones first is the builder's call); **Adaugă ședința**; **Marchează blocat** or,
  when the range has red slots, **Deblochează** (replaces today's click-to-toggle so blocking stays
  reachable); **Închide**. Escape closes.
- **Warning:** before adding, run the existing hard-rule check of the new session against the week. If any
  hard code fires, show a modal listing each rule with the existing `REASON_TAGS`/`REASONS` texts, buttons
  **Anulează** (focused) and **Continuă**. Soft codes (child gap) do not warn.
- **Popover for a session:** session text and therapist; **Elimină ședința**; for a pinned one also
  **Eliberează**.
- **Feedback:** every one of these edits (add, remove, release, block, unblock) answers with a toast that
  offers **Anulează**, through the existing `useToasts` + `undoable` pattern (DESIGN.md, Toasts), instead of
  an inline confirmation. The rule warning stays a modal, because the user asked to choose before the
  session is added.
- Any of these edits drops an open proposal, like every other edit today (in practice none is open, since the
  grid is read-only then).

### Colour
Pinned sessions: light purple fill with a darker purple line (spreadsheet palette, e.g. `#d9d2e9` fill,
`#674ea7` line), added as tokens next to `--moved`. Purple because blue is already the child-filter highlight.
Applies in the base week and in a proposal (where pinned items are `kept`). Legend: "Fixată manual", always
shown. The hover card names it ("Fixată manual"). A screen-reader suffix ", fixată" like the existing
", mutată".

### Persistence
- localStorage: `isSession` accepts `pinned` only when absent or `true`.
- Own Excel export: the Ședințe sheet gains a last column **Fixată** with `da` for pinned sessions;
  import reads `da` as pinned, anything else as not. Older files without the column import unchanged.
- `mergeOrar` (edited Orar sheet re-import): a session whose id is reused from the data sheet keeps that
  session's pin.

## Left to the builder
- Popover/modal component structure, and whether the existing editors' `Confirm` can be reused.
- Exact pointer handling for drag (pointer events, touch vs mouse) as long as tap-to-select works on touch.
- Whether the Orar sheet in the export also fills pinned cells purple; only if the AAT importer is shown
  not to misread that fill.
- Id format for new sessions.
- Child order in the select.
