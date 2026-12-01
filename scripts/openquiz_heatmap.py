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
    width, height = max(352, columns * 16 + 28), 210
    first = f"{MONTHS[start.month - 1]} {start.year}" if start.year != end.year else MONTHS[start.month - 1]
    period = f"{first} – {MONTHS[end.month - 1]} {end.year}"
    svg = [
        f'<svg xmlns="http://www.w3.org/2000/svg" width="{width}" height="{height}" viewBox="0 0 {width} {height}" role="img" aria-labelledby="title desc">',
        '<title id="title">Words per day</title>',
        f'<desc id="desc">OpenQuiz vocabulary activity, {period}. Each square represents one day, weeks start Monday. '
        'Dashed cells have no recorded word count; empty outlined cells are future days. '
        'Colors represent 0, 1–25, 26–50, 51–100 and 101+ words.</desc>',
        f'<rect x=".5" y=".5" width="{width - 1}" height="{height - 1}" rx="6" fill="{BACKGROUND}" stroke="#586575"/>',
        '<g font-family="DejaVu Sans Mono,Consolas,monospace" fill="#e6edf3">',
        '<text x="16" y="26" font-size="13">Words per day</text>',
        f'<text x="{width - 16}" y="26" font-size="11" fill="#b6c2d2" text-anchor="end">{period}</text>',
    ]
    for offset in range(4):
        year, month = divmod(month_index + offset, 12)
        first_day = date(year, month + 1, 1)
        x = 16 + (first_day - grid_start).days // 7 * 16
        svg.append(f'<text x="{x}" y="49" font-size="11">{MONTHS[month]}</text>')

    day = start
    while day <= end:
        key = day.isoformat()
        values = archive.get(key, [None, None])
        words = values[1]
        x = 16 + (day - grid_start).days // 7 * 16
        y = 58 + day.weekday() * 16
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
            f'<rect {attributes} data-state="{state}" x="{x}" y="{y}" width="12" height="12" rx="2" '
            f'fill="{color}" stroke="{stroke}"{dashed} aria-label="{key}: {escape(label)}"/>'
        )
        day += timedelta(days=1)

    for index, label in enumerate(("0", "1–25", "26–50", "51–100", "101+")):
        x = 16 + index * 65
        svg.append(f'<rect x="{x}" y="184" width="11" height="11" rx="2" fill="{COLORS[index]}" stroke="#24302b"/>')
        svg.append(f'<text x="{x + 16}" y="194" font-size="10">{label}</text>')
    return "\n".join([*svg, "</g>", "</svg>", ""])
