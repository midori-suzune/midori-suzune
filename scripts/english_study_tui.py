#!/usr/bin/env python3
"""Generate the English study card with weekly study, skill charts and a four-month heatmap."""

from __future__ import annotations

import json
import math
import re
import sys
from calendar import monthrange
from datetime import date, datetime, timedelta
from html import escape
from pathlib import Path
from zoneinfo import ZoneInfo

sys.path.insert(0, str(Path(__file__).resolve().parent))
from terminal_themes import THEMES

REPO_ROOT = Path(__file__).resolve().parent.parent
README_PATH = REPO_ROOT / "README.md"
CHART_DATA_PATH = REPO_ROOT / "assets" / "english-study-chart" / "data.json"
HISTORY_PATH = REPO_ROOT / "assets" / "openquiz-history.json"
OUT_SVG = REPO_ROOT / "assets" / "english-study-tui.svg"

MONTHS = ("Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec")
SPARK_CHARS = "▁▂▃▄▅▆▇█"
SPINNER_FRAMES = ("⠋", "⠙", "⠹", "⠸", "⠼", "⠴", "⠦", "⠧", "⠇", "⠏")
SKILL_BAR_HEIGHT = 75
SKILL_BASELINE = 39 + SKILL_BAR_HEIGHT
SKILL_PANEL_HEIGHT = SKILL_BASELINE + 80
SKILLS = (
    ("vocabulary", "Vocabulary", "sapphire"),
    ("speaking", "Speaking", "peach"),
    ("listening", "Listening", "yellow"),
    ("grammar", "Reading", "mauve"),
)

# Tokyo Minimal graduated blue ramp (matching cecon123 tokyominimal)
HEATMAP_LEVELS = (
    ("#24283b", "0.75"),
    ("#283a5c", "1"),
    ("#3b5994", "1"),
    ("#5b84d6", "1"),
    ("#89c4f4", "1"),
)


def _number(value, name: str):
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not math.isfinite(value) or value < 0:
        raise ValueError(f"{name} must be a finite nonnegative number")
    return value


def _time_label(minutes: float, compact: bool = False) -> str:
    hours, mins = divmod(round(minutes), 60)
    if compact:
        return f"{hours}h{mins:02d}" if mins else f"{hours}h"
    return f"{hours}h {mins:02d}m"


def extract_realm(readme_text: str) -> tuple[str, str]:
    """Return (current_realm, percentage_str) parsed from README VOCAB_RANK block."""
    rank_block = re.search(
        r"<!--\s*VOCAB_RANK:START\s*-->(.*?)<!--\s*VOCAB_RANK:END\s*-->",
        readme_text,
        re.DOTALL,
    )
    rank_m = (
        re.search(r"^\s*([^\n`]+?)\s+[⣿⣀]+\s+(\d+(?:\.\d+)?)%", rank_block.group(1), re.MULTILINE)
        if rank_block
        else None
    )
    if not rank_m:
        return "In progress", ""
    label = rank_m.group(1).strip()
    current = label.split("→", 1)[0].strip() if "→" in label else label
    pct = f"{float(rank_m.group(2)):.1f}%"
    return current, pct


def read_skill_history(readme_text: str, today: date, history: dict | None = None) -> dict:
    """Merge daily counter snapshots without adding the same sync twice."""
    if history is None:
        history = {}
    stats = re.search(
        r"<!--\s*OPENQUIZ_STATS:START\s*-->(.*?)<!--\s*OPENQUIZ_STATS:END\s*-->",
        readme_text,
        re.DOTALL,
    )
    if not stats:
        return history
    marker = re.search(r"<!--\s*OPENQUIZ_SKILLS:(.*?)-->", stats.group(1), re.DOTALL)
    if not marker:
        return history
    try:
        records = json.loads(marker.group(1))
    except (ValueError, RecursionError):
        return history
    if not isinstance(records, dict):
        return history

    for day, record in records.items():
        try:
            parsed = date.fromisoformat(day)
        except ValueError:
            continue
        if parsed > today or parsed.isoformat() != day or not isinstance(record, dict):
            continue
        for key, _, _ in SKILLS:
            seconds = record.get(key)
            if type(seconds) is int and 0 < seconds <= 86400:
                counts = history.setdefault(day, {})
                counts[key] = max(counts.get(key, 0), seconds)
    return history


def read_skill_week(history: dict, dates: list[str]) -> dict[str, list[int]]:
    return {key: [history.get(day, {}).get(key, 0) for day in dates] for key, _, _ in SKILLS}


def _skill_duration(seconds: int) -> str:
    return "<1m" if 0 < seconds < 60 else _time_label(seconds / 60)


def render_skill_panel(history: dict, dates: list[str], colors: dict[str, str]) -> str:
    """Draw the four skills in fixed order with a common daily scale."""
    week = read_skill_week(history, dates)
    total = sum(sum(series) for series in week.values())
    peak = max(max(series) for series in week.values())
    weekdays = ("Mo", "Tu", "We", "Th", "Fr", "Sa", "Su")
    labels = [weekdays[date.fromisoformat(day).weekday()] for day in dates]
    parts = [
        '    <g id="top-skills" transform="translate(0 412)" '
        'font-family="JetBrains Mono,Fira Code,Consolas,monospace" font-size="11.5" font-weight="500">',
        f'      <rect x="24" width="812" height="{SKILL_PANEL_HEIGHT}" rx="9" fill="{colors["mantle"]}" '
        f'fill-opacity=".58" stroke="{colors["surface0"]}"/>',
        f'      <rect x="34" y="-7" width="120" height="14" fill="{colors["base_mid"]}"/>',
        f'      <text x="40" y="4" font-weight="700" fill="{colors["teal"]}">top-skills</text>',
        f'      <text x="116" y="4" fill="{colors["subtext0"]}">(7d)</text>',
    ]
    for index, (key, name, color_key) in enumerate(SKILLS):
        left = 24 + index * 203
        color = colors[color_key]
        seconds = sum(week[key])
        percentage = f"{seconds / total:.1%}" if total else "—"
        duration = _skill_duration(seconds) if total else "—"
        if index:
            parts.append(
                f'      <rect x="{left}" y="14" width="1" height="{SKILL_PANEL_HEIGHT - 26}" fill="{colors["surface1"]}" opacity=".7"/>'
            )
        parts.extend([
            f'      <g data-skill="{key}">',
            f'        <text x="{left + 16}" y="27" font-size="12" font-weight="650" fill="{colors["white"]}">{name}</text>',
            f'        <text x="{left + 187}" y="27" font-weight="650" fill="{color}" text-anchor="end">{percentage}</text>',
        ])
        for i, (day, value) in enumerate(zip(dates, week[key])):
            center = left + 28 + i * 24.5
            height = max(2, SKILL_BAR_HEIGHT * value / peak) if value else 2
            fill = color if value else colors["surface1"]
            day_duration = _skill_duration(value) if total else "—"
            parts.append(
                f'        <rect data-date="{day}" x="{center - 7:g}" y="{SKILL_BASELINE - height:.2f}" '
                f'width="14" height="{height:.2f}" rx="2" fill="{fill}">'
                f'<title>{day}: {escape(day_duration)}</title></rect>'
            )
            parts.append(
                f'        <text x="{center:g}" y="{SKILL_BASELINE + 16}" font-size="10" fill="{colors["subtext0"]}" '
                f'text-anchor="middle">{labels[i]}</text>'
            )
        cumulative = sum(day.get(key, 0) for day in history.values())
        for label, value, offset, tone in (
            ("7d", duration, 40, "subtext1"),
            ("Total", _skill_duration(cumulative) if history else "—", 67, "white"),
        ):
            y = SKILL_BASELINE + offset
            parts.extend([
                f'        <text x="{left + 16}" y="{y}" fill="{colors["subtext0"]}">{label}</text>',
                f'        <text x="{left + 187}" y="{y}" font-weight="650" fill="{colors[tone]}" '
                f'text-anchor="end">{escape(value)}</text>',
            ])
        parts.append('      </g>')
    parts.append('    </g>')
    return "\n".join(parts)


def build(
    data: dict,
    archive: dict,
    today: date,
    readme_text: str = "",
    theme_name: str = "tokyonight",
    skill_history: dict | None = None,
) -> str:
    C = THEMES[theme_name]
    days = data["days"]
    if len(days) != 7:
        raise ValueError("days must contain exactly seven entries, oldest first")

    minimum = _number(data.get("max_hours", 5), "max_hours")
    goal = _number(data.get("daily_goal_hours", 3), "daily_goal_hours")
    if minimum <= 0 or int(minimum) != minimum:
        raise ValueError("max_hours must be a positive whole number")

    for day in days:
        if day["minutes"] is not None:
            _number(day["minutes"], "minutes")
        if day["words"] is not None:
            _number(day["words"], "words")

    streak = data.get("longest_streak_days")
    if streak is not None:
        _number(streak, "longest_streak_days")

    maximum = max(
        int(minimum),
        math.ceil(goal),
        *(math.ceil(day["minutes"] / 60) for day in days if day["minutes"] is not None),
    )
    time_days = sum(day["minutes"] is not None for day in days)
    word_days = sum(day["words"] is not None for day in days)
    total_minutes = sum(day["minutes"] or 0 for day in days)
    total_words = sum(day["words"] or 0 for day in days)

    study_label = _time_label(total_minutes) if time_days else "—"
    words_label = f"{total_words:g} words" if word_days else "—"
    streak_label = f"{streak:g} days" if streak is not None else "—"
    realm_name, realm_pct = extract_realm(readme_text)

    # Heatmap date range (current month + 3 previous months, Monday-first)
    month_index = today.year * 12 + today.month - 1 - 3
    start_year, start_month = divmod(month_index, 12)
    start = date(start_year, start_month + 1, 1)
    end = today.replace(day=monthrange(today.year, today.month)[1])
    grid_start = start - timedelta(days=start.weekday())
    columns = (end - grid_start).days // 7 + 1

    first_month_label = f"{MONTHS[start.month - 1]} {start.year}" if start.year != end.year else MONTHS[start.month - 1]
    period = f"{first_month_label} – {MONTHS[end.month - 1]} {end.year}"

    width, height = 860, 412 + SKILL_PANEL_HEIGHT + 20
    dates = [day["date"] for day in days]
    if skill_history is None:
        skill_history = read_skill_history(readme_text, today)
    skill_panel = render_skill_panel(skill_history, dates, C)

    # --- KPI strip (4 cards) ---
    kpi_parts: list[str] = []
    kpi_cards = [
        (24,  "[*]", " Study (7d)",  study_label,  C["red"],    None),
        (230, "[+]", " Words (7d)",  words_label,  C["green"],  None),
        (436, "[^]", " Best Streak", streak_label, C["peach"],  None),
        (642, "[~]", " Realm",       realm_name,   C["yellow"], realm_pct),
    ]
    for kx, ktag, klabel, kval, ktag_col, kextra in kpi_cards:
        kpi_parts.append(
            f'    <rect x="{kx}" y="76" width="194" height="54" rx="8" fill="{C["mantle"]}" stroke="{C["surface0"]}" stroke-width="1"/>'
        )
        kpi_parts.append(
            f'    <text x="{kx + 12}" y="95" class="kk">'
            f'<tspan fill="{ktag_col}" font-weight="700">{escape(ktag)}</tspan>'
            f'<tspan fill="{C["subtext0"]}">{escape(klabel)}</tspan>'
            f"</text>"
        )
        if kextra:
            kpi_parts.append(
                f'    <text x="{kx + 12}" y="118" class="kv" fill="{C["white"]}">'
                f'{escape(kval)}<tspan fill="{C["subtext1"]}" font-size="12.5" font-weight="600"> {escape(kextra)}</tspan>'
                f"</text>"
            )
        else:
            kpi_parts.append(
                f'    <text x="{kx + 12}" y="118" class="kv" fill="{C["white"]}">{escape(kval)}</text>'
            )

    # --- Left panel: 7-day study bar chart ---
    # Panel: x=24..402 (w=378), y=146..392 (h=246)
    chart_parts: list[str] = []
    p_left, p_right, p_top, p_bottom = 64.0, 384.0, 186.0, 354.0
    p_height = p_bottom - p_top

    for hour in range(maximum + 1):
        y = p_bottom - hour / maximum * p_height
        is_goal_tick = (hour == goal)
        if hour > 0 and not is_goal_tick:
            chart_parts.append(
                f'    <line x1="{p_left:.1f}" y1="{y:.2f}" x2="{p_right:.1f}" y2="{y:.2f}" '
                f'stroke="{C["surface0"]}" stroke-width="1" stroke-dasharray="3 3"/>'
            )
        tick_col = C["yellow"] if is_goal_tick else C["overlay1"]
        chart_parts.append(
            f'    <text x="{p_left - 8:.1f}" y="{y + 3.5:.2f}" class="ax" fill="{tick_col}" text-anchor="end">{hour}h</text>'
        )

    goal_y = p_bottom - goal / maximum * p_height
    chart_parts.append(
        f'    <line x1="{p_left:.1f}" y1="{goal_y:.2f}" x2="{p_right:.1f}" y2="{goal_y:.2f}" '
        f'stroke="{C["yellow"]}" stroke-width="1.2" stroke-dasharray="5 3" opacity="0.88"/>'
    )
    chart_parts.append(
        f'    <line x1="{p_left:.1f}" y1="{p_bottom:.1f}" x2="{p_right:.1f}" y2="{p_bottom:.1f}" '
        f'stroke="{C["surface1"]}" stroke-width="1.2"/>'
    )

    step = (p_right - p_left) / 7.0
    bar_w = 24.0
    for idx, day in enumerate(days):
        cx = p_left + step * (idx + 0.5)
        minutes = day["minutes"]
        if minutes is not None and minutes > 0:
            bar_h = max(3.0, minutes / (maximum * 60.0) * p_height)
            by = p_bottom - bar_h
            fill_ref = "url(#barGoal)" if minutes >= goal * 60.0 else "url(#barNorm)"
            chart_parts.append(
                f'    <rect x="{cx - bar_w / 2:.2f}" y="{by:.2f}" width="{bar_w:.1f}" height="{bar_h:.2f}" rx="4" fill="{fill_ref}">'
                f'<title>{escape(day["date"])}: {_time_label(minutes)}</title></rect>'
            )
            chart_parts.append(
                f'    <text x="{cx:.2f}" y="{max(p_top - 4, by - 6):.2f}" class="bv" fill="{C["text"]}" text-anchor="middle">'
                f'{escape(_time_label(minutes, compact=True))}</text>'
            )
        elif minutes == 0:
            chart_parts.append(
                f'    <text x="{cx:.2f}" y="{p_bottom - 6:.2f}" class="bv" fill="{C["overlay0"]}" text-anchor="middle">0h</text>'
            )
        else:
            chart_parts.append(
                f'    <text x="{cx:.2f}" y="{p_bottom - 6:.2f}" class="bv" fill="{C["overlay0"]}" text-anchor="middle">—</text>'
            )
        chart_parts.append(
            f'    <text x="{cx:.2f}" y="374" class="dl" fill="{C["subtext0"]}" text-anchor="middle">{escape(day["day"])}</text>'
        )

    # --- Right panel: 4-month words heatmap (cecon123 Tokyo Minimal style) ---
    # Panel: x=416..836 (w=420), y=146..392 (h=246)
    hm_parts: list[str] = []
    if columns <= 18:
        cell, pitch = 15, 19
    else:
        cell, pitch = 14, 18
    grid_w = (columns - 1) * pitch + cell
    hm_left_area = 466
    hm_avail = 820 - hm_left_area
    grid_x = hm_left_area + max(0, (hm_avail - grid_w) // 2)
    grid_y = 196

    for offset in range(4):
        m_yr, m_mo = divmod(month_index + offset, 12)
        first_day = date(m_yr, m_mo + 1, 1)
        mx = grid_x + (first_day - grid_start).days // 7 * pitch
        hm_parts.append(f'    <text x="{mx}" y="182" class="ax" fill="{C["subtext0"]}">{MONTHS[m_mo]}</text>')

    for row_idx, day_name in ((0, "Mon"), (2, "Wed"), (4, "Fri")):
        dy = grid_y + row_idx * pitch + cell - 3
        hm_parts.append(f'    <text x="{grid_x - 8}" y="{dy}" class="ax" fill="{C["overlay1"]}" text-anchor="end">{day_name}</text>')

    week_totals = [0] * columns
    cur_day = start
    while cur_day <= end:
        key = cur_day.isoformat()
        values = archive.get(key, [None, None])
        words = values[1]
        col_idx = (cur_day - grid_start).days // 7
        cx = grid_x + col_idx * pitch
        cy = grid_y + cur_day.weekday() * pitch
        attrs = f'data-date="{key}"'
        extra = ""
        if cur_day > today:
            state, fill, label = "future", C["mantle"], "future day"
            extra = f' stroke="{C["surface0"]}" stroke-width="0.9"'
        elif words is None:
            state, fill, label = "unknown", C["surface0"], "no recorded word count"
            extra = ' opacity="0.32"'
        else:
            if type(words) is not int or words < 0:
                raise ValueError(f"Invalid word count for {key}")
            level = sum(words > limit for limit in (0, 25, 50, 100))
            fill, opacity = HEATMAP_LEVELS[level]
            state, label = "recorded", f"{words} words"
            attrs += f' data-words="{words}"'
            week_totals[col_idx] += words
            if level >= 2:
                extra += f' class="hw hw{(col_idx // 3) % 6}"'
            if opacity != "1":
                extra += f' opacity="{opacity}"'
        hm_parts.append(
            f'    <rect {attrs} data-state="{state}" x="{cx}" y="{cy}" width="{cell}" height="{cell}" rx="2.5" '
            f'fill="{fill}"{extra} aria-label="{key}: {escape(label)}">'
            f"<title>{key}: {escape(label)}</title></rect>"
        )
        cur_day += timedelta(days=1)

    # Heatmap footer: weekly velocity sparkline + cecon123 Less/More square legend
    max_wt = max(week_totals) or 1
    spark = "".join(
        SPARK_CHARS[min(len(SPARK_CHARS) - 1, int(math.sqrt(wt / max_wt) * (len(SPARK_CHARS) - 1)))]
        for wt in week_totals
    )
    foot_y = 374
    hm_parts.append(f'    <text x="{grid_x - 8}" y="{foot_y}" class="ax" fill="{C["overlay1"]}" text-anchor="end">vel</text>')
    hm_parts.append(f'    <text x="{grid_x}" y="{foot_y}" class="spk" fill="{C["lavender"]}" xml:space="preserve">{spark}</text>')
    lx0 = 678
    hm_parts.append(f'    <text x="{lx0}" y="{foot_y}" class="ax" fill="{C["overlay1"]}">Less</text>')
    for idx, (lcol, lop) in enumerate(HEATMAP_LEVELS):
        bx = lx0 + 30 + idx * 14
        op_attr = f' opacity="{lop}"' if lop != "1" else ""
        hm_parts.append(
            f'    <rect x="{bx}" y="{foot_y - 9:.1f}" width="10" height="10" rx="2" fill="{lcol}"{op_attr}/>'
        )
    hm_parts.append(f'    <text x="{lx0 + 104}" y="{foot_y}" class="ax" fill="{C["overlay1"]}">More</text>')

    # Animated Braille spinner CSS
    n_spin = len(SPINNER_FRAMES)
    spin_dur = 1.0
    spin_step = 100.0 / n_spin
    spin_css = " ".join(
        f".s{i}{{animation-delay:{-((n_spin - i) * spin_dur / n_spin):.3f}s}}"
        for i in range(n_spin)
    )
    spin_nodes = "\n".join(
        f'    <text x="797" y="60" class="sp s{i}" fill="{C["sky"]}">{ch}</text>'
        for i, ch in enumerate(SPINNER_FRAMES)
    )

    goal_tag = f"(goal {goal:g}h)"
    left_title_w = 114 + len(goal_tag) * 6.8
    right_title_w = 124 + len(period) * 6.8

    return f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {width} {height}" width="{width}" height="{height}" role="img" aria-label="midori-suzune — English study TUI dashboard ({escape(period)})">
  <defs>
    <linearGradient id="ebg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="{C["base"]}"/>
      <stop offset="60%" stop-color="{C["base_mid"]}"/>
      <stop offset="100%" stop-color="{C["mantle"]}"/>
    </linearGradient>
    <linearGradient id="barNorm" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#d85c6a"/>
      <stop offset="100%" stop-color="#a8434f"/>
    </linearGradient>
    <linearGradient id="barGoal" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#58b878"/>
      <stop offset="100%" stop-color="#3a855c"/>
    </linearGradient>
    <clipPath id="ewc"><rect x="1" y="1" width="{width - 2}" height="{height - 2}" rx="12"/></clipPath>
  </defs>
  <style>
    .wt{{font-family:'JetBrains Mono','Fira Code','SFMono-Regular',Consolas,monospace;font-size:12px;font-weight:600;fill:{C["subtext1"]}}}
    .pr{{font-family:'JetBrains Mono','Fira Code','SFMono-Regular',Consolas,monospace;font-size:12px;font-weight:500}}
    .kk{{font-family:'JetBrains Mono','Fira Code','SFMono-Regular',Consolas,monospace;font-size:10.5px;font-weight:500}}
    .kv{{font-family:'JetBrains Mono','Fira Code','SFMono-Regular',Consolas,monospace;font-size:15.5px;font-weight:700}}
    .pt{{font-family:'JetBrains Mono','Fira Code','SFMono-Regular',Consolas,monospace;font-size:11.5px;font-weight:700}}
    .ax{{font-family:'JetBrains Mono','Fira Code','SFMono-Regular',Consolas,monospace;font-size:10px;font-weight:500}}
    .bv{{font-family:'JetBrains Mono','Fira Code','SFMono-Regular',Consolas,monospace;font-size:9.5px;font-weight:600}}
    .dl{{font-family:'JetBrains Mono','Fira Code','SFMono-Regular',Consolas,monospace;font-size:10.5px;font-weight:500}}
    .spk{{font-family:'JetBrains Mono','Fira Code','SFMono-Regular',Consolas,monospace;font-size:11.5px;font-weight:500;letter-spacing:1.2px}}
    .cur{{animation:blink 1.05s steps(1,end) infinite}}
    @keyframes blink{{0%,50%{{opacity:1}}50.01%,100%{{opacity:0}}}}
    .sp{{font-family:'JetBrains Mono','Fira Code','SFMono-Regular',Consolas,monospace;font-size:12px;font-weight:700;opacity:0;animation:spin {spin_dur:.2f}s step-end infinite}}
    {spin_css}
    @keyframes spin{{0%{{opacity:1}}{spin_step:.4f}%{{opacity:0}}100%{{opacity:0}}}}
    .hw{{animation:hwave 4.8s ease-in-out infinite}}
    .hw0{{animation-delay:0s}}.hw1{{animation-delay:.55s}}.hw2{{animation-delay:1.10s}}
    .hw3{{animation-delay:1.65s}}.hw4{{animation-delay:2.20s}}.hw5{{animation-delay:2.75s}}
    @keyframes hwave{{0%,100%{{opacity:1}}50%{{opacity:.68}}}}
    @media (prefers-reduced-motion:reduce){{.cur,.sp,.hw{{animation:none}}.s0{{opacity:1}}}}
  </style>
  <g clip-path="url(#ewc)">
    <rect width="{width}" height="{height}" fill="url(#ebg)"/>
    <rect width="{width}" height="36" fill="{C["mantle"]}"/>
    <line x1="0" y1="36" x2="{width}" y2="36" stroke="{C["surface0"]}" stroke-width="1"/>
    <g stroke="{C["subtext0"]}" stroke-width="1.35" stroke-linecap="round">
      <line x1="19" y1="18" x2="27" y2="18"/><line x1="23" y1="14" x2="23" y2="22"/>
      <line x1="35" y1="12" x2="35" y2="24" stroke="{C["surface1"]}" stroke-width="1"/>
      <path d="M42 16.5l3 3 3-3" fill="none"/>
    </g>
    <text x="{width / 2:.1f}" y="22" text-anchor="middle" class="wt">~/english — openquiz --tui</text>
    <g>
      <circle cx="{width - 74}" cy="18" r="8.5" fill="{C["surface0"]}" opacity="0.65"/>
      <line x1="{width - 78}" y1="18" x2="{width - 70}" y2="18" stroke="{C["subtext1"]}" stroke-width="1.2" stroke-linecap="round"/>
      <circle cx="{width - 48}" cy="18" r="8.5" fill="{C["surface0"]}" opacity="0.65"/>
      <rect x="{width - 51.2}" y="14.8" width="6.4" height="6.4" rx="1.1" fill="none" stroke="{C["subtext1"]}" stroke-width="1.15"/>
      <circle cx="{width - 22}" cy="18" r="8.5" fill="{C["surface0"]}" opacity="0.65"/>
      <path d="M{width - 25} 15l6 6M{width - 19} 15l-6 6" stroke="{C["subtext1"]}" stroke-width="1.2" stroke-linecap="round"/>
    </g>
    <text x="24" y="60" class="pr">
      <tspan fill="{C["blue"]}" font-weight="600">suzune@linux</tspan>
      <tspan fill="{C["pink"]}"> ~/english</tspan>
      <tspan fill="{C["mauve"]}" font-weight="700"> &gt; </tspan>
      <tspan fill="{C["green"]}" font-weight="600">openquiz stats --tui</tspan>
    </text>
    <rect class="cur" x="352" y="49" width="7.5" height="13" rx="1.2" fill="{C["mauve"]}"/>
{spin_nodes}
    <text x="836" y="60" class="pr" fill="{C["subtext0"]}" text-anchor="end">live</text>
{chr(10).join(kpi_parts)}
    <rect x="24" y="148" width="378" height="244" rx="9" fill="{C["mantle"]}" fill-opacity="0.58" stroke="{C["surface0"]}" stroke-width="1"/>
    <rect x="34" y="141" width="{left_title_w:.1f}" height="14" fill="{C["base_mid"]}"/>
    <text x="40" y="152" class="pt"><tspan fill="{C["sky"]}">study-last-7d</tspan><tspan fill="{C["overlay1"]}" font-weight="500"> {escape(goal_tag)}</tspan></text>
{chr(10).join(chart_parts)}
    <rect x="416" y="148" width="420" height="244" rx="9" fill="{C["mantle"]}" fill-opacity="0.58" stroke="{C["surface0"]}" stroke-width="1"/>
    <rect x="426" y="141" width="{right_title_w:.1f}" height="14" fill="{C["base_mid"]}"/>
    <text x="432" y="152" class="pt"><tspan fill="{C["green"]}">words-per-day</tspan><tspan fill="{C["overlay1"]}" font-weight="500"> ({escape(period)})</tspan></text>
{chr(10).join(hm_parts)}
{skill_panel}
  </g>
  <rect x="0.75" y="0.75" width="{width - 1.5}" height="{height - 1.5}" rx="12" fill="none" stroke="{C["surface0"]}" stroke-width="1.5"/>
</svg>
"""


def update_english_tui(today: date | None = None, theme_name: str = "tokyonight") -> Path:
    if today is None:
        today = datetime.now(ZoneInfo("Asia/Ho_Chi_Minh")).date()
    data = json.loads(CHART_DATA_PATH.read_text(encoding="utf-8"))
    archive = json.loads(HISTORY_PATH.read_text(encoding="utf-8")) if HISTORY_PATH.exists() else {}
    readme_text = README_PATH.read_text(encoding="utf-8") if README_PATH.exists() else ""
    skills_path = HISTORY_PATH.with_name("openquiz-skills.json")
    saved = skills_path.read_text(encoding="utf-8") if skills_path.exists() else ""
    skills = read_skill_history(readme_text, today, json.loads(saved) if saved else {})
    svg = build(data, archive, today, readme_text, theme_name, skill_history=skills)
    snapshot = json.dumps(skills, indent=2, sort_keys=True) + "\n"
    if skills and snapshot != saved:
        skills_path.write_text(snapshot, encoding="utf-8")
    OUT_SVG.parent.mkdir(parents=True, exist_ok=True)
    if not OUT_SVG.exists() or OUT_SVG.read_text(encoding="utf-8") != svg:
        OUT_SVG.write_text(svg, encoding="utf-8")
    return OUT_SVG


if __name__ == "__main__":
    out = update_english_tui()
    print(f"Generated {out.name} ({out.stat().st_size / 1024:.1f} KB)")
