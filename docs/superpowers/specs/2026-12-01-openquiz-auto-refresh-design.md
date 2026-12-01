# OpenQuiz automatic refresh

The user requested automatic chart updates and recovery from missed daily resets,
then asked for implementation and a push to the profile repository.

## Approach

- Refresh on README pushes without a skip-CI marker, after successful existing
  learning-stats workflows, and on hourly/nightly schedules as fallback.
- Remove the skip-CI marker from the local PreMiD sync message. Do not push the
  OpenQuiz activity or change its token.
- Use one refresh workflow to reset stale summary lines and build all charts.
  Keep the old reset workflow as a manual entry point to the same workflow.
- Check the date of the latest OpenQuiz activity before resetting Today; reset
  This Week only if the snapshot predates the current Vietnam calendar week.
- Keep historical activity, available-day totals, the two seven-day headings,
  and longest streak unchanged. Refresh the currently stale generated files.

Only a daily schedule was rejected because a missed run leaves stale data for
another day. Push-only was rejected because time passing produces no push,
legacy presences still use skip-CI markers, and GitHub bot pushes do not normally
trigger another push workflow.

## Limits

Schedules are best effort, not exact-time guarantees. Old presence builds rely
on the fallbacks until the user reloads the newly built local activity. Data not
yet synced from OpenQuiz cannot be invented.
