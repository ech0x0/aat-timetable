# Generator rules (as the code behaves, after M9 and the audit fixes)

Source: `src/engine/generate.ts`, `validate.ts`, `explain.ts`, `totals.ts`. Audited 2026-12-13.

## 1. Hard rules: never broken (except by pinned sessions)

1. Nothing on a therapist's block (red, pauză, absent).
2. Nothing on a day the child is marked absent.
3. Only compatible therapists; in a group, every child must be compatible.
4. Only inside the child's availability windows (several per day allowed; a day with no window means the child doesn't come).
5. Several children together only as an approved group, never containing a forbidden set. Children together who are not an approved group are reported as "Grup neaprobat"; "Grup interzis" is only for a forbidden set.
6. A child is never in two places at once; a therapist never has two sessions at once, unless together they form an approved group.
7. Therapist caps: 6 h contract → 5 h/day, 25 h/week; 8 h contract → 6.5 h/day, 32.5 h/week. Group time counts once.
8. Child daily maximum ("Max./zi"), if set.
9. Times stay on the 30-minute grid, 08:00–18:30; a session's length never changes.

Pinned sessions (light purple, including ones placed with Plasează oricum) are never checked or moved.

## 2. Warnings only

- A child waits more than 30 minutes between two sessions on one day.
- A child gets fewer hours in the week than their weekly target. The generator never adds sessions.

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

## 4. Optimizează (improves the whole week)

Like Generează, with these differences:
- Any non-pinned, non-group session may move, not only broken ones: to shorten children's waits, same day, or another day only where the child already comes and only to end a wait over 30 minutes.
- **Păstrează terapeutul copilului on (default):** a session keeps its therapist; there is no load balancing. Only broken sessions may change therapist.
- **Off:** any session may go to another compatible therapist at the same time to even out hours.
- Back-to-back sessions with the same therapist and children are merged into one.
- Never made worse: hard rules, the children's waiting, the number of days a child comes, pins and groups.

## 5. De ce nu and Plasează oricum

- De ce nu: for each compatible therapist, the least-bad slot that day and what blocks it. As in Generează, a wait at the session's original day and time does not count: it was already in the week.
- Plasează oricum may bend only: therapist daily cap, therapist weekly cap, a child waiting over 30 minutes. Never an absence, a block, an overlap, incompatibility, availability, a forbidden or unapproved group or the child's daily maximum.
- Up to 3 options, one per therapist and day: same day first, then the fewest and smallest overruns, the nearest day and time, and the own therapist. The chosen one becomes a pin.

## 6. Limits

- Deterministic: the same input always gives the same result.
- The joint search stops after 5,000 checks per round; when it does, nothing says so.
- When two sessions compete for a place in the week, which one stays does not depend on the order they are listed in: by day, then (for a child's daily maximum) the usual therapist, then the earlier start.
- A split group's children may land at different times or days; the group is not put back together later.
