# OpenQuiz daily vocabulary heatmap

Replace the monthly line chart below the seven-day chart with a static SVG.
Use the approved compact dark design, small square cells, abbreviated months,
Words per day heading, date range and legend 0 / 1–25 / 26–50 / 51–100 / 101+.
There are no weekday labels, cursor, selected cell or hover UI.

Show the current Vietnam calendar month and three previous months. Week columns
start Monday. Future days within the current month have empty outlined cells.
Missing observations remain unknown. Real observed zero counts use the zero
color. Keep all historical dates in assets/openquiz-history.json across years.
Use actual daily observations only; do not distribute old sample monthly totals.

PreMiD retains local daily observations, sends all of them (including missed
days) when the snapshot changes, at most once per five minutes, and acknowledges
only successful writes. Use Asia/Ho_Chi_Minh dates and midnight boundaries.
Preserve existing README sections and remote daily observations when merging.
Explicit nullable daily records distinguish missing metrics from real zero.
Keep the legacy seven-day payload readable for existing callers.

Reuse the existing serialized Actions pipeline, README-push triggers, hourly
minute-17 recovery, nightly refresh, date-aware reset and manual entry point.
The workflow updates archive, seven-day chart and heatmap together. Calendar
midnight rolls the display forward; late observations may revise past days.

The OpenQuiz activity remains local. Its existing token is outside this change.
The profile changes stay reviewable locally until the user requests publishing.
