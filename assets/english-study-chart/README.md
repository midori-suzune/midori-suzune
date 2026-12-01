# English Study Chart

This 600 × 300 SVG replaces the old English Progress card in the profile README.
It shows the last seven local calendar days (oldest to newest), daily OpenQuiz study
minutes and words, and the longest OpenQuiz streak recorded by the chart. A dash means data has not been synced;
it is not treated as zero. The axis grows automatically for days over five hours.
Totals add the available days; the SVG description reports how many days have
data when the window is incomplete. The study and words headings stay unchanged.
The initial `data.json` was seeded from the Oct 20–26 OpenQuiz records; current
README sync data takes priority over that earlier snapshot. The historical
times were measured before the presence-timer fix; no sample data from the ZIP
is used.

The PreMiD OpenQuiz presence shows four daily activity rows and syncs seven days
of data in a hidden `OPENQUIZ_DAYS` comment in the README near
23:30 local time. `.github/workflows/english-study-chart.yml` refreshes after a
README push, after a successful `Update IELTS Stats` workflow (whose bot commits
do not trigger push workflows), and on a nightly 23:45 Vietnam schedule. An
hourly schedule at minute 17 provides recovery if a run was missed and rolls the
chart window forward when the date changes. GitHub schedules are best effort,
not exact-time guarantees.

The same pipeline resets `Today` only when the latest activity date predates
today in Vietnam. It resets `This Week` only when that snapshot predates the
current Monday, including recovery from a missed Monday run. Delayed runs cannot
erase a snapshot already synced today. Activity rows, hidden daily data and total
study time are not reset. The legacy reset workflow remains a manual entry point
to this shared pipeline.

The local PreMiD sync commit no longer uses `[skip ci]`, so a new sync can trigger
the README push workflow immediately. Older activity builds still using that
marker rely on the fallback runs until rebuilt/reloaded. Generated bot commits
retain `[skip ci]` to avoid loops. If the browser was not open for the OpenQuiz
sync, missing days stay unknown instead of being fabricated.
The current streak is stored in the hidden `<!-- OPENQUIZ_STREAK:65 -->` README
comment. The chart keeps the maximum observed value (including the previously
recorded 71-day streak), so the displayed record does not reset when the current
streak drops. Earlier streaks not recorded by the chart cannot be inferred.
The updater prefers the seven-day hidden comment over the visible four-day table,
but accepts older READMEs without that comment. Previously recorded dates that
have rolled off a short table are preserved until they leave the seven-day window.

To rebuild locally after the README is updated:

```bash
python3 scripts/update-english-study-chart.py
```

`daily_goal_hours`, `max_hours` (minimum axis height), and `bar_opacity` can be
adjusted in `data.json`. The script maintains the `days` and
`longest_streak_days` field using the README's current streak and previous chart
record. No API calls are made by the script.
