# Generator rules (as the code behaves, after M15)

Source: `src/engine/generate.ts`, `validate.ts`, `explain.ts`, `accept.ts`, `gaps.ts`, `balance.ts`, `totals.ts`. Audited 2026-12-13.

## 1. Hard rules: never broken (except by pinned sessions)

1. Nothing on a therapist's block (red, pauză, absent).
2. Nothing on a day the child is marked absent.
3. Only compatible therapists; in a group, every child must be compatible.
4. Only inside the child's availability windows (several per day allowed; a day with no window means the child doesn't come).
5. Several children together only as an approved group, never containing a forbidden set. Children together who are not an approved group are reported as "Grup neaprobat"; "Grup interzis" is only for a forbidden set.
6. A child is never in two places at once; a therapist never has two sessions at once, unless together they form an approved group.
7. Therapist caps: 6 h contract → 5 h/day, 25 h/week; 8 h contract → 6.5 h/day, 32.5 h/week. Group time counts once.
8. Child daily maximum ("Max./zi"), if set.
9. Times stay on the 30-minute grid, 08:00–18:30; a session's length never changes, except that Echilibrează may lengthen a session of a child under their weekly hours (section 4d).
10. No new block longer than the child's "Max. bloc". When the coordinator set none, it is the child's longest block in the week being replanned, and never below 60 minutes: the app never makes a child's block longer than what the child already does. A block is a run of the child's back-to-back (or overlapping) sessions that day, of any therapist. Neither button makes one: not by re-placing, closing a gap or merging. A block already in the week is left alone, and so is a session put back at its original day and time (the block there was already in the week). One long session alone is not a block over the limit.

Pinned sessions (light purple, including ones placed with Plasează oricum) are never checked or moved.

## 2. Warnings only

- A child waits more than 30 minutes between two sessions on one day.
- A child gets fewer hours in the week than their weekly target. The generator never adds sessions.
- A child has back-to-back sessions longer than the Max. bloc the coordinator set ("Bloc prea lung"). Only for children with a Max. bloc set, and only ones already in the week: the generator never makes a new one (rule 10).

Nothing checks therapist breaks any more; pauses are only the blocks the coordinator draws.

## 3. Generează (repair only)

1. A child absent on a day: a group session that day keeps its slot without them, and the child's part becomes an individual session to re-place. The group shows as changed (moved, from the whole group), even though its slot stays. Their individual sessions that day are re-placed.
2. Pins stay as they are.
3. Every other session that still breaks no hard rule stays exactly as it is. When a child's daily maximum lets only some of the child's sessions that day stay, the one with the child's usual therapist stays (the therapist with the most minutes with that child in the week); on a tie, the earlier one. The order of the sessions in the week does not matter.
4. Each broken session is re-placed, trying in this order:
   1. the same day and time with another compatible therapist;
   2. another time the same day;
   3. another day: days the child already comes first, then the nearest day.
   A child absence is the exception: there the same therapist comes first, on another day.
   Among equal options, it prefers less waiting for the child, the time nearest the original, and the original therapist.
5. All re-placed sessions are then searched together, moving up to 2 of them to make room for another, to reduce day changes first and time changes second.
6. A re-placed session may shift to shorten a child's wait, but never further from where it was, and it keeps its therapist while it does.
7. Generează never evens out the therapists' hours: a re-placed session changes therapist only when the search needs another one. Evening out is Optimizează's job.
8. A re-placed session that still leaves a child waiting over 30 minutes becomes Neplasată ("Așteptare prea lungă"), unless it is at its original day and time.
9. Neplasate sessions get one more try, this time also joining an approved group.
10. Last resort: a group that still fits nowhere whole is split into one session per child ("Grup despărțit"). Each child is re-placed on their own under the same rules, and each shows as moved, from the group. A child who still fits nowhere stays Neplasat; if no child fits, the group stays Neplasată whole.
11. A Neplasată session says why it had to move, then what blocks its best other slot (the one with the fewest broken rules). It does not list every rule met anywhere in the week.
12. Sessions left Neplasate from earlier rounds are retried on every Generează.

## 4. Optimizează (improves the whole week, gently)

Like Generează, with these differences:
- Broken sessions are re-placed as in Generează (sections 3.4–3.12), next to the child's other sessions.
- Any non-pinned, non-group session may also move, but only to end a child's wait over 30 minutes. A shorter gap is rest and stays. The move is at most 60 minutes from where the session was, on the same day, and in the same half of the day (starting before 13:00, or from 13:00 on). A week where no child waits over 30 minutes is left as it is.
- When no such move of the waiting child's own sessions (one, or two together) ends a wait over 30 minutes, one other child's session that stands in the way (same therapist, same time) may move to make room ("Loc făcut"), by the same limits: at most 60 minutes, the same day and half of the day, with its own therapist, within every child's Max. bloc. Pinned sessions and groups never make room, and neither do re-placed sessions. It is accepted only if the wait ends and no child of a moved session waits longer; less waiting first, then fewer and smaller moves. Example (Demo mic): M.N. 10:00 → 9:00 with Ș. on Wednesday lets M.B.'s 9:00–10:00 and 12:00–12:30 become 10:00–11:00 and 11:00–11:30 (then joined into one session).
- **Păstrează terapeutul copilului on (default):** a session keeps its therapist; there is no load balancing. Only broken sessions may change therapist.
- **Off:** any session may go to another compatible therapist at the same time to even out hours, but only when that narrows the gap between the two therapists' shares of their weekly cap by at least 1 point: an even swap that only trades their percentages is no move. On Demo mare this moves nothing, and rightly: the therapists are 84–96% full, only 2 of the 180 possible hand-overs at the same time find the other therapist free, and both would fill G.V. to 100%, which is less even, not more.
- Back-to-back sessions with the same therapist and children are merged into one, only up to the child's Max. bloc; a longer run is merged in parts that fit.
- Never made worse: hard rules, the children's waiting, the number of days a child comes, pins and groups.
- Each child's changes (as per-child approval links them, section 4b) must improve the week alone: less waiting (and, with the checkbox off, a more even load). A set that does not is dropped from the proposal. So approving only some children never leaves a half-done change that the next Optimizează undoes (no session flips between two therapists from one run to the next). Merges alone stay.

## 4b. Per-child approval (after Optimizează or Echilibrează)

- The changes are listed per child, with the child's waiting in the week before and after (all gaps between their sessions on one day, in minutes). Each child has a checkbox, ticked by default; Aprobă applies only the ticked children, and every other child's sessions stay exactly as in the week before. Generează stays all-or-nothing.
- Some children's changes depend on each other and share one checkbox: the children of one session (a group, or a group that was split); a change that adds hours to a therapist's day or week that would then go over the cap, with the changes taking enough hours away from that day or week (the first ones, enough to stay within the cap; two changes that only add hours are never linked for that, and a change that adds hours that still fit links to nothing); and changes where applying one without the other would put two sessions at the same time with one therapist or one child (for example one child moves into the slot another child left). The link is symmetric.
- A session moved to make room and the child it made room for share one checkbox: either alone would put two sessions at the same time with one therapist.
- A change to a session that broke a rule (an absence, a block) cannot go back, so it is always applied, and so is any change it depends on.
- The result never breaks a hard rule that the whole proposal does not.
- Every checkbox, applied alone, improves the week (sections 4 and 4d): a repeated Optimizează or Echilibrează never undoes what was approved. Approving every child, the next run moves nothing more; approving one child per run, the runs end after about one run per child the first proposal changed.


## 4c. Bigger fixes for the waits left (Avertismente)

- For each child and day still with a wait over 30 minutes, the smallest fix that ends every such wait that day by moving one or two of the child's sessions that day. Pinned sessions and groups stay; a moved session keeps its therapist.
- It keeps every hard rule (section 1), including Max. bloc (by default the child's longest block in the week shown), and gives the child no new wait over 30 minutes on another day.
- It may break Optimizează's limits, and says which: more than 60 minutes (`bigShift`), across 13:00 (`otherHalf`), or to another day the child already comes (`otherDay`).
- Smallest: fewest broken limits, then fewest minutes moved (another day counts as 24 h per day), then fewest moves, then the earliest slots. Deterministic. A day with no such fix gets none.
- Mută oricum applies it as pinned sessions. Example (Demo mic, after Optimizează): D.C. on Thursday, 8:00–10:00 with A.A. and 14:30–16:00 with Ș.

## 4d. Echilibrează (does everything: waits, warnings, then balance)

- First what Optimizează does (section 4, keeping each child's therapist), then everything a move can fix, then the therapists' load.
- Cost, in order: hard rules (never broken; pins never move); warnings, as few as possible (a wait over 30 minutes, a block over Max. bloc, a child under their weekly hours); then the minutes children still lack of their weekly hours, and the waiting a child has on a day beyond what they had there before; then the balance; then the fewest and smallest changes.
- Balance: for each therapist, the share points off the team's mean, squared, plus 8 × their day spread in hours, squared. A therapist's day spread is their longest day minus their shortest, counting only days they work. The team is the therapists with sessions in the week; only they take sessions.
- Changes cost: each moved session, plus its shift and added length; another therapist costs more (an even swap never pays), one the child has not worked with that week more still; another day a little more.
- Moves, with no gentle limits: any non-pinned, non-group session may go to any time, either half of the day, on any day the child already comes (never a new day for the family), with any compatible therapist. One other session may move anywhere to make room for it ("Loc făcut"), and that is how two sessions swap. A session of a child under their weekly hours ("Sub ținta de ore") may grow by 30 minutes at either end, never longer than the child's Max. bloc.
- Search: the best move (one session, or two where one makes room) while one lowers the cost; then, from a fixed seed, a few sessions are moved to random valid slots and the search runs again, keeping the best week found (at most 20 such rounds, stopping after 4 without a better week). Deterministic.
- Every hard rule holds, checked like validate for every move made. No block over Max. bloc is made or made longer; one that is there may be split ("Bloc prea lung"). Pinned sessions and groups stay where they are, and nothing joins a group.
- Each change says why: "Așteptare scurtată" (its child waits less), "Bloc prea lung" (its child's long block is split), "Sub ținta de ore" (longer), "Echilibrare" (another therapist), "Zi echilibrată" (another day), "Loc făcut" (moved out of the way of another change).
- Each child's changes must lower the cost alone (as in section 4); a set that does not is dropped. Sessions left Neplasate stay Neplasate.
- Approved per child, as after Optimizează (section 4b).
- Demo mic: the 5 waits over 30 minutes (D.C. Thursday included) go; shares 43%, 56%, 75% become 58%, 58%, 58%; the day spreads go from 3 h to 1, 2 and 1 h; 11 sessions move; under 0.5 s. Demo mare has no warning before or after; one hand-over brings the shares from 84–96% to 88–96%; under 0.5 s.

## 5. De ce nu and Plasează oricum

- De ce nu: for each compatible therapist, the least-bad slot that day and what blocks it. As in Generează, a wait at the session's original day and time does not count: it was already in the week.
- Plasează oricum may bend only: therapist daily cap, therapist weekly cap, a child waiting over 30 minutes. Never an absence, a block, an overlap, incompatibility, availability, a forbidden or unapproved group, the child's daily maximum or a new block over the child's Max. bloc.
- Up to 3 options, one per therapist and day: same day first, then the fewest and smallest overruns, the nearest day and time, and the own therapist. The chosen one becomes a pin.

## 6. Limits

- Deterministic: the same input always gives the same result.
- The joint search stops after 5,000 checks per round; when it does, nothing says so.
- When two sessions compete for a place in the week, which one stays does not depend on the order they are listed in: by day, then (for a child's daily maximum) the usual therapist, then the earlier start.
- A split group's children may land at different times or days; the group is not put back together later.
- Max. bloc can leave a session Neplasată where an earlier version placed it next to the child's other sessions, making a block longer than the child already had (most often a long session, which then needs a 30-minute break before or after it).
- De ce nu takes the default Max. bloc from the week it is given, with the session at its own slot, unless it is passed the week being replanned.
- The make-room step tries one other session only, never a chain; re-placed sessions never make room.
- Per-child approval links changes by their sessions (same time, same therapist, same child), their reasons and, when it is given the data, the therapists' caps. Without the data it links every change that moves hours to and from one therapist's day or week. It may link more children than strictly needed, never fewer.
- Echilibrează looks at one move, or two where one makes room, at a time, plus the random restarts. It can stop where a longer chain of moves would balance better. It never gives a child a new day, so a wait or a missing hour that only another day would fix stays (as a warning). It does not place sessions left Neplasate.
- A set of changes dropped because it does not improve the week alone may have helped together with another set; the proposal is then a little less good than the search found, but every checkbox is safe alone.
