-- Task due dates carry a time of day so sorting and overdue respect the clock,
-- not only the calendar day. Existing DATE values become midnight on that day.
ALTER TABLE "project_tasks" ALTER COLUMN "due_date" SET DATA TYPE TIMESTAMP(3);
