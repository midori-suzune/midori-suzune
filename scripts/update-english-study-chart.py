#!/usr/bin/env python3
"""Update the OpenQuiz chart and monthly history from README activity."""

import importlib.util
import json
import re
import sys
from datetime import date, datetime, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from english_study_tui import update_english_tui
from generate_hero import update_hero
from openquiz_heatmap import build as build_heatmap

ROOT = Path(__file__).resolve().parent.parent
CHART = ROOT / "assets" / "english-study-chart"
START = "<!-- OPENQUIZ_STATS:START -->"
END = "<!-- OPENQUIZ_STATS:END -->"
HISTORY_IMAGE = "assets/openquiz-heatmap.svg"
ROW = re.compile(
    r"^\s*(\d{2}\.\d{2}\.\d{2})\s+\w+\s+((?:\d+\s+hrs?\s+)?\d+\s+mins)\s+(\d+\s+words|—)\s*$",
    re.MULTILINE,
)


def read_activity(readme, observed_only=False):
    start = readme.find(START)
    end = readme.find(END, start + len(START))
    if start == -1 or end == -1:
        raise ValueError("Missing OPENQUIZ_STATS markers in README")
    section = readme[start + len(START):end]
    activity = section.split("📅 OpenQuiz Activity", 1)
    if len(activity) != 2:
        raise ValueError("Missing OpenQuiz Activity table in README")

    recorded = {}
    for match in ROW.finditer(activity[1]):
        day = datetime.strptime(match.group(1), "%y.%m.%d").date()
        duration = match.group(2)
        hours = re.search(r"(\d+)\s+hrs?", duration)
        minutes = re.search(r"(\d+)\s+mins", duration)
        words = match.group(3)
        recorded[day] = {
            "minutes": (int(hours.group(1)) * 60 if hours else 0) + int(minutes.group(1)),
            "words": int(words.split()[0]) if words != "—" else None,
        }
    observed = "<!-- OPENQUIZ_RECORDS:" in section
    marker = "OPENQUIZ_RECORDS" if observed else "OPENQUIZ_DAYS"
    if f"<!-- {marker}:" in section:
        hidden = re.search(rf"<!-- {marker}:(\{{[^\n]*\}})\s*-->", section)
        if not hidden:
            raise ValueError(f"Invalid {marker} comment in README")
        hidden_days = json.loads(hidden.group(1))
        if not isinstance(hidden_days, dict):
            raise ValueError(f"{marker} must be a date-to-stats object")
        recorded = {}
        for key, values in hidden_days.items():
            if (not isinstance(values, list) or len(values) != 2
                    or any(value is not None and (type(value) is not int or value < 0) for value in values)
                    or (observed and values == [None, None])
                    or (not observed and None in values)):
                raise ValueError(f"Invalid {marker} daily stats")
            parsed_date = date.fromisoformat(key)
            if parsed_date.isoformat() != key:
                raise ValueError(f"Invalid {marker} date")
            recorded[parsed_date] = {"minutes": values[0], "words": values[1]}

    if not recorded and not observed:
        raise ValueError("No parseable OpenQuiz daily activity rows in README")
    if observed_only and not observed:
        # Old presences emitted zero/zero placeholders for unobserved dates.
        recorded = {day: values for day, values in recorded.items()
                    if values["minutes"] or values["words"]}

    streak = re.search(r"<!-- OPENQUIZ_STREAK:\s*(\d+)\s*-->", section, re.IGNORECASE)
    if not streak:
        # Support README sections written before streak moved to an HTML comment.
        streak = re.search(r"^Streak:\s*(\d+)\s*days\s*$", section, re.MULTILINE | re.IGNORECASE)
    return recorded, int(streak.group(1)) if streak else None


def read_days(readme, today, previous_days=()):
    recorded, streak = read_activity(readme)
    previous = {day["date"]: day for day in previous_days}
    days = []
    for offset in range(6, -1, -1):
        day = today - timedelta(days=offset)
        old = previous.get(day.isoformat(), {"minutes": None, "words": None})
        fresh = recorded.get(day, {})
        values = {metric: fresh.get(metric) if fresh.get(metric) is not None else old[metric]
                  for metric in ("minutes", "words")}
        days.append({"date": day.isoformat(), "day": day.strftime("%a"), **values})

    return days, streak


def merge_history(archive, recorded):
    for day, values in recorded.items():
        minutes, words = values["minutes"], values["words"]
        key = day.isoformat()
        previous_minutes, previous_words = archive.get(key, [None, None])
        archive[key] = [
            minutes if minutes is not None else previous_minutes,
            words if words is not None else previous_words,
        ]


def update_history(today):
    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    archive_path = ROOT / "assets" / "openquiz-history.json"
    archive_text = archive_path.read_text(encoding="utf-8") if archive_path.exists() else "{}"
    archive = json.loads(archive_text)
    recorded, _ = read_activity(readme, observed_only=True)
    recorded = {day: values for day, values in recorded.items() if day <= today}
    merge_history(archive, recorded)
    svg_path = ROOT / HISTORY_IMAGE
    svg = build_heatmap(archive, today)
    new_archive = json.dumps(archive, indent=2, sort_keys=True) + "\n"
    if new_archive != archive_text:
        archive_path.write_text(new_archive, encoding="utf-8")
    if not svg_path.exists() or svg_path.read_text(encoding="utf-8") != svg:
        svg_path.write_text(svg, encoding="utf-8")


def update_chart(today=None):
    if today is None:
        today = datetime.now(ZoneInfo("Asia/Ho_Chi_Minh")).date()
    readme = (ROOT / "README.md").read_text(encoding="utf-8")
    data_path = CHART / "data.json"
    data = json.loads(data_path.read_text(encoding="utf-8")) if data_path.exists() else {
        "daily_goal_hours": 3,
        "max_hours": 5,
        "bar_opacity": 0.75,
    }
    data["days"], current_streak = read_days(readme, today, data.get("days", ()))
    previous_streak = data.pop("current_streak_days", None)
    recorded_streaks = (data.get("longest_streak_days"), previous_streak, current_streak)
    data["longest_streak_days"] = max(
        (streak for streak in recorded_streaks if streak is not None),
        default=None,
    )
    new_data = json.dumps(data, ensure_ascii=False, indent=2) + "\n"
    if not data_path.exists() or data_path.read_text(encoding="utf-8") != new_data:
        data_path.write_text(new_data, encoding="utf-8")

    sys.dont_write_bytecode = True
    spec = importlib.util.spec_from_file_location("english_study_chart", CHART / "build_card.py")
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    new_svg = module.build(data)
    svg_path = CHART / "english-study-chart.svg"
    if not svg_path.exists() or svg_path.read_text(encoding="utf-8") != new_svg:
        svg_path.write_text(new_svg, encoding="utf-8")


if __name__ == "__main__":
    today = datetime.now(ZoneInfo("Asia/Ho_Chi_Minh")).date()
    update_chart(today)
    update_history(today)
    update_english_tui(today)
    update_hero()
