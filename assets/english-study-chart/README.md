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

The PreMiD OpenQuiz presence shows four daily activity rows. The updated local
activity checks learning metrics every 30 seconds and syncs changed snapshots
at most once per five minutes throughout the day. Dates and midnight boundaries
use `Asia/Ho_Chi_Minh`. Its `OPENQUIZ_RECORDS` README comment sends all available
local daily observations, including missed dates older than seven days. Each
date maps to `[minutes, words]`; `null` means a metric was not observed, while
zero is an actual recorded value. Counts merge with previous remote records to
preserve progress after a local reset. A failed write is retried without marking
the snapshot as sent. The browser must be open for local observations to sync.

`.github/workflows/english-study-chart.yml` refreshes after a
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
The updater prefers explicit `OPENQUIZ_RECORDS`, then the legacy seven-day hidden
comment, then the visible four-day table. Previously recorded dates that
have rolled off a short table are preserved until they leave the seven-day window.

## Daily vocabulary heatmap

The compact static SVG at `assets/openquiz-heatmap.svg` replaces the old monthly
line chart below the seven-day chart. It shows the current Vietnam calendar month
and three preceding months, with Monday-first week columns and 15-pixel cells
spaced 19 pixels apart. Its native 600 × 251 canvas matches its README display size, using the weekly
card's monospace font and 0.7-pixel outer border without upscaling. The heatmap
uses 14-pixel heading text, 10.5-pixel month/range labels and 9.5-pixel legend text.
The five legend levels are 0, 1–25, 26–50, 51–100 and 101+ words. Future dates are
empty outlined cells; dates without a recorded word count have a dashed outline.
It has no hover UI. A cross-year range includes both years.

The same workflow archives daily data in `assets/openquiz-history.json` and
regenerates both SVGs together, committing only changed files. The display window
rolls forward as Vietnam dates change; archived dates are kept across months and
years, and late syncs can update previous dates. Legacy zero/zero placeholders
are omitted from the archive because they do not prove an observation. No sample
monthly totals are converted into daily records. Old browser builds still using
the nightly-only transport need to be replaced by the rebuilt local activity.

To rebuild locally after the README is updated:

```bash
python3 scripts/update-english-study-chart.py
```

`daily_goal_hours`, `max_hours` (minimum axis height), and `bar_opacity` can be
adjusted in `data.json`. The script maintains the `days` and
`longest_streak_days` field using the README's current streak and previous chart
record. No API calls are made by the script.
