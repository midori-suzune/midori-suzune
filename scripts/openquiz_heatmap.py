"""Build a static four-month daily vocabulary heatmap."""

from calendar import monthrange
from datetime import date, timedelta
from xml.sax.saxutils import escape


MONTHS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")
COLORS = ("#161b22", "#163525", "#245b37", "#3e8455", "#7de39d")
BACKGROUND = "#0d1117"


def build(archive, today):
    month_index = today.year * 12 + today.month - 1 - 3
    year, month = divmod(month_index, 12)
    start = date(year, month + 1, 1)
    end = today.replace(day=monthrange(today.year, today.month)[1])
    grid_start = start - timedelta(days=start.weekday())
    columns = (end - grid_start).days // 7 + 1
    width = 600
    cell, pitch = 15, 19
    grid_x = (width - ((columns - 1) * pitch + cell)) // 2
    grid_y = 72
    legend_y = grid_y + 6 * pitch + cell + 22
    height = legend_y + 28
    first = f"{MONTHS[start.month - 1]} {start.year}" if start.year != end.year else MONTHS[start.month - 1]
    period = f"{first} – {MONTHS[end.month - 1]} {end.year}"
    svg = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}" role="img" aria-labelledby="title desc">',
        '<title id="title">Words per day</title>',
        f'<desc id="desc">OpenQuiz vocabulary activity, {period}. Each square represents one day, weeks start Monday. '
        'Dashed cells have no recorded word count; empty outlined cells are future days. '
        'Colors represent 0, 1–25, 26–50, 51–100 and 101+ words.</desc>',
        f'<rect x=".5" y=".5" width="{width - 1}" height="{height - 1}" rx="6" fill="{BACKGROUND}" stroke="#586575" stroke-width="0.7"/>',
        '<g font-family="DejaVu Sans Mono,Consolas,monospace" fill="#e6edf3">',
        '<text x="24" y="32" font-size="14">Words per day</text>',
        f'<text x="{width - 24}" y="32" font-size="10.5" fill="#b6c2d2" text-anchor="end">{period}</text>',
    ]
    for offset in range(4):
        year, month = divmod(month_index + offset, 12)
        first_day = date(year, month + 1, 1)
        x = grid_x + (first_day - grid_start).days // 7 * pitch
        svg.append(f'<text x="{x}" y="58" font-size="10.5" fill="#b6c2d2">{MONTHS[month]}</text>')

    day = start
    while day <= end:
        key = day.isoformat()
        values = archive.get(key, [None, None])
        words = values[1]
        x = grid_x + (day - grid_start).days // 7 * pitch
        y = grid_y + day.weekday() * pitch
        attributes = f'data-date="{key}"'
        stroke, dashed = "#30363d", ""
        if day > today:
            state, color, label = "future", BACKGROUND, "future day"
        elif words is None:
            state, color, label = "unknown", "#10161f", "no recorded word count"
            dashed = ' stroke-dasharray="2 2"'
        else:
            if type(words) is not int or words < 0:
                raise ValueError(f"Invalid word count for {key}")
            level = sum(words > limit for limit in (0, 25, 50, 100))
            state, color, label = "recorded", COLORS[level], f"{words} words"
            stroke = "#24302b"
            attributes += f' data-words="{words}"'
        svg.append(
            f'<rect {attributes} data-state="{state}" x="{x}" y="{y}" width="{cell}" height="{cell}" rx="2" '
            f'fill="{color}" stroke="{stroke}" stroke-width="0.7"{dashed} aria-label="{key}: {escape(label)}"/>'
        )
        day += timedelta(days=1)

    for index, label in enumerate(("0", "1–25", "26–50", "51–100", "101+")):
        x = 140 + index * 65
        svg.append(f'<rect x="{x}" y="{legend_y}" width="11" height="11" rx="2" fill="{COLORS[index]}" stroke="#24302b" stroke-width="0.7"/>')
        svg.append(f'<text x="{x + 16}" y="{legend_y + 10}" font-size="9.5" fill="#b6c2d2">{label}</text>')
    return "\n".join([*svg, "</g>", "</svg>", ""])
