# Product: Orar AAT

Weekly therapy timetable planner for Asociația Autism Transilvania.

## Who uses it

A therapy coordinator at a desk, during office hours, who today keeps the week in an Excel sheet ("Demo 10 copii"). They know that sheet by heart and plan by looking at it.

## The job

Load the usual week (from Excel or the built-in demo), edit the constraints (red blocks, absences, child availability, child–therapist compatibilities, groups), and click **Generează** to get a proposed week. Each session comes back as păstrată (kept), mutată (moved, showing where from) or neacoperită (uncovered, with the reason). The coordinator approves, the proposal becomes the new base week, and it can be exported back to Excel.

## Constraints

- All UI copy is Romanian, with correct diacritics.
- Fully client-side; state lives in the browser, Excel is how data moves between people.
- The timetable must stay recognisable as the coordinator's own sheet.

## Surfaces

- The week grid (base week and proposal): Operate.
- The constraint editors (therapists, children and their availability, compatibilities, groups): Operate.
