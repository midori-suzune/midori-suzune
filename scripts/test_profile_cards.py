import json
import sys
import unittest
import xml.etree.ElementTree as ET
from datetime import date
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import english_study_tui
import generate_github_stats
import generate_hero
import generate_tech_stack

NS = {"svg": "http://www.w3.org/2000/svg"}

SAMPLE_README = """
<!-- OPENQUIZ_STATS:START -->
Mastered: 948 words
<!-- OPENQUIZ_STREAK:16 -->

<!-- VOCAB_RANK:START -->
```text
Trúc Cơ → Kết Đan  ⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣿⣀⣀⣀⣀⣀⣀⣀  77.50%  (930 / 1200 words)
```
<!-- VOCAB_RANK:END -->

```text
Total        71 hrs 0 mins
```
<!-- OPENQUIZ_STATS:END -->

![Code Time](http://img.shields.io/badge/Code%20Time-1%2C790%20hrs%2054%20mins-blue?style=flat)
"""

SKILL_DATES = [f"2026-12-{day}" for day in range(15, 22)]
SAMPLE_SKILLS = {
    "2026-12-19": {"vocabulary": 4200, "speaking": 3600, "listening": 1200, "grammar": 1200},
    "2026-12-20": {"vocabulary": 6600, "speaking": 3000, "listening": 3000, "grammar": 1200},
}


def skill_readme(skills):
    end = "<!-- OPENQUIZ_STATS:END -->"
    return SAMPLE_README.replace(end, f"<!-- OPENQUIZ_SKILLS:{json.dumps(skills)} -->\n{end}")


class ProfileCardsTest(unittest.TestCase):
    def test_skill_week_uses_chart_dates_and_seconds(self):
        readme = skill_readme({
            **SAMPLE_SKILLS,
            "2026-12-14": {"vocabulary": 900},
            "2026-12-21": {"other": 180},
            "2026-12-22": {"grammar": 600},
            "unknown": {"speaking": 300},
        })
        history = english_study_tui.read_skill_history(readme, date(2026, 12, 21))
        week = english_study_tui.read_skill_week(history, SKILL_DATES)
        self.assertEqual(list(week), ["vocabulary", "speaking", "listening", "grammar"])
        self.assertEqual(week["vocabulary"], [0, 0, 0, 0, 4200, 6600, 0])
        self.assertEqual(week["speaking"], [0, 0, 0, 0, 3600, 3000, 0])
        self.assertEqual(week["listening"], [0, 0, 0, 0, 1200, 3000, 0])
        self.assertEqual(week["grammar"], [0, 0, 0, 0, 1200, 1200, 0])
        self.assertEqual(sum(map(sum, week.values())), 24000)

    def test_skill_week_ignores_invalid_seconds_individually(self):
        readme = skill_readme({
            "2026-12-15": {"vocabulary": -1, "speaking": True, "listening": 86401, "grammar": 13},
            "2026-12-16": {"vocabulary": 86400, "speaking": "30", "listening": 1.5},
            "2026-12-17": [],
        })
        history = english_study_tui.read_skill_history(readme, date(2026, 12, 21))
        week = english_study_tui.read_skill_week(history, SKILL_DATES)
        self.assertEqual(week["vocabulary"], [0, 86400, 0, 0, 0, 0, 0])
        self.assertEqual(week["grammar"], [13, 0, 0, 0, 0, 0, 0])
        self.assertEqual(week["speaking"], [0] * 7)
        self.assertEqual(week["listening"], [0] * 7)

    def test_skill_week_requires_valid_marker_inside_stats(self):
        marker = f"<!-- OPENQUIZ_SKILLS:{json.dumps(SAMPLE_SKILLS)} -->"
        broken = skill_readme({}).replace("OPENQUIZ_SKILLS:{}", "OPENQUIZ_SKILLS:{")
        empty = {key: [0] * 7 for key in ("vocabulary", "speaking", "listening", "grammar")}
        for readme in (SAMPLE_README, marker + SAMPLE_README, SAMPLE_README + marker, broken, skill_readme([])):
            with self.subTest(readme=readme):
                history = english_study_tui.read_skill_history(readme, date(2026, 12, 21))
                self.assertEqual(english_study_tui.read_skill_week(history, SKILL_DATES), empty)

    def test_extract_live_stats_parses_readme_cleanly(self):
        stats = generate_hero.extract_live_stats(SAMPLE_README)
        self.assertEqual(stats["english"], "948 words · 71h total")
        self.assertEqual(stats["realm"], "Trúc Cơ → Kết Đan (77.5%)")
        self.assertEqual(stats["codetime"], "1,790 hrs (WakaTime)")

    def test_hero_svg_structure_and_content(self):
        svg_text = generate_hero.build_hero_svg(SAMPLE_README, theme_name="tokyonight", n_frames=4)
        root = ET.fromstring(svg_text)
        self.assertEqual(root.attrib["width"], "860")
        self.assertEqual(root.attrib["height"], "420")

        texts = ["".join(node.itertext()) for node in root.findall(".//svg:text", NS)]
        joined = "\n".join(texts)
        self.assertIn("Linux Mint", joined)
        self.assertNotIn("daily driver", joined)
        self.assertNotIn("(@midori-suzune)", joined)
        self.assertNotIn("AniList", joined)
        self.assertNotIn("streak", joined)
        self.assertIn("fastfetch --ascii cosmos3d", joined)
        self.assertIn("Langs", joined)
        self.assertIn("Java · TS · JS", joined)
        self.assertNotIn("HTML/CSS", joined)
        self.assertIn("Harness", joined)
        self.assertIn("T3 Code · OpenChamber · Antigravity · Codex", joined)
        self.assertNotIn("OpenCode", joined)
        self.assertNotIn("Stack", joined)
        self.assertIn("Focus", joined)
        self.assertIn("CS Fundamentals · System Design · English", joined)
        self.assertIn("948 words · 71h total", joined)
        self.assertIn("Trúc Cơ → Kết Đan (77.5%)", joined)
        self.assertNotIn("```", joined)

        values = [node for node in root.findall(".//svg:text", NS) if node.attrib.get("class") == "ff-v"]
        self.assertEqual(len(values), 9)
        for node in values:
            self.assertEqual(node.attrib.get("fill"), "#c0caf5")

        english_fills = [span.attrib.get("fill") for span in values[6].findall("svg:tspan", NS)]
        self.assertEqual(english_fills, ["#9ece6a", "#737aa2", "#7dcfff"])
        realm_fills = [span.attrib.get("fill") for span in values[7].findall("svg:tspan", NS)]
        self.assertEqual(realm_fills, ["#73daca", "#737aa2", "#e0af68", "#c0caf5", "#bb9af7"])

    def test_tech_stack_svg_structure_and_icons(self):
        svg_text = generate_tech_stack.render_svg("tokyonight")
        root = ET.fromstring(svg_text)
        self.assertEqual(root.attrib["width"], "860")
        self.assertEqual(root.attrib["height"], "360")

        sections = [
            "".join(node.itertext())
            for node in root.findall(".//svg:text", NS)
            if node.attrib.get("class") == "sec"
        ]
        self.assertEqual(
            sections,
            [
                "❯ ./core-stack/",
                "❯ ./devops & infra/",
                "❯ ./editors & tools/",
                "❯ ./agents & harnesses/",
            ],
        )

        labels = [
            node.text
            for node in root.findall(".//svg:text", NS)
            if node.attrib.get("class") == "lbl"
        ]
        self.assertEqual(len(labels), 22)
        self.assertIn("SpringBoot", labels)
        self.assertIn("LazyVim", labels)
        self.assertIn("IntelliJ IDEA", labels)
        for removed in ("Spring", "HTML", "CSS", "DBeaver", "GitHub"):
            self.assertNotIn(removed, labels)
        for tool in ("OpenCode", "T3 Code", "OpenChamber", "Antigravity", "Codex"):
            self.assertIn(tool, labels)

        icon_svgs = root.findall(".//svg:svg", NS)
        self.assertEqual(len(icon_svgs), 22)

        pill_rects = [
            rect
            for rect in root.findall(".//svg:rect", NS)
            if rect.attrib.get("rx") == "7"
        ]
        self.assertEqual(len(pill_rects), 22)
        for rect in pill_rects:
            right_edge = float(rect.attrib["x"]) + float(rect.attrib["width"])
            self.assertLessEqual(right_edge, 836.0)

    def test_english_study_tui_combines_chart_and_toned_emerald_heatmap(self):
        sample_data = {
            "daily_goal_hours": 3,
            "max_hours": 5,
            "longest_streak_days": 71,
            "days": [
                {"date": "2026-11-27", "day": "Fri", "minutes": 0, "words": 0},
                {"date": "2026-11-28", "day": "Sat", "minutes": 115, "words": 104},
                {"date": "2026-11-29", "day": "Sun", "minutes": 38, "words": 104},
                {"date": "2026-11-30", "day": "Mon", "minutes": 90, "words": 104},
                {"date": "2026-12-01", "day": "Tue", "minutes": 31, "words": 27},
                {"date": "2026-12-02", "day": "Wed", "minutes": 25, "words": 27},
                {"date": "2026-12-03", "day": "Thu", "minutes": None, "words": None},
            ],
        }
        sample_archive = {
            "2026-11-28": [115, 104],
            "2026-11-29": [38, 60],
            "2026-12-01": [31, 27],
            "2026-12-02": [25, 10],
        }
        svg_text = english_study_tui.build(
            sample_data, sample_archive, date(2026, 12, 3), readme_text=SAMPLE_README
        )
        root = ET.fromstring(svg_text)
        self.assertEqual(root.attrib["width"], "860")
        self.assertEqual(root.get("viewBox"), "0 0 860 602")
        frames = root.findall(".//svg:rect[@y='148']", NS)
        self.assertEqual([(r.get("x"), r.get("height")) for r in frames], [("24", "244"), ("416", "244")])
        self.assertIn("top-skills", "".join(root.itertext()))
        panel = root.find(".//svg:g[@id='top-skills']", NS)
        self.assertIsNotNone(panel)
        self.assertEqual([n.text for n in panel.findall(".//svg:text", NS)].count("—"), 8)
        bars = panel.findall(".//svg:rect[@data-date]", NS)
        self.assertEqual(len(bars), 28)
        self.assertEqual({(float(b.get("height")), b.get("fill")) for b in bars}, {(2, "#3b4261")})

        joined = "\n".join("".join(node.itertext()) for node in root.findall(".//svg:text", NS))
        for expected in ("4h 59m", "366 words", "71 days", "Trúc Cơ", "77.5%", "Sep – Dec 2026", "vel", "Less", "More"):
            self.assertIn(expected, joined)

        cells = {
            node.attrib["data-date"]: node.attrib
            for node in root.findall(".//svg:rect[@data-state]", NS)
        }
        self.assertEqual(cells["2026-11-28"]["fill"], "#89c4f4")
        self.assertEqual(cells["2026-11-29"]["fill"], "#5b84d6")
        self.assertEqual(cells["2026-12-01"]["fill"], "#3b5994")
        self.assertEqual(cells["2026-12-02"]["fill"], "#283a5c")
        self.assertEqual(cells["2026-12-04"]["data-state"], "future")

    def skill_panel(self, skills):
        data = {"days": [
            {"date": day, "day": day[5:], "minutes": 90, "words": 5} for day in SKILL_DATES
        ]}
        root = ET.fromstring(english_study_tui.build(data, {}, date(2026, 12, 21), skill_readme(skills)))
        panel = root.find(".//svg:g[@id='top-skills']", NS)
        self.assertIsNotNone(panel)
        return panel

    def test_repeat_skill_sync_uses_highest_daily_count_per_skill(self):
        history = {"2026-12-21": {"speaking": 100, "grammar": 60}}
        readme = skill_readme({"2026-12-21": {"speaking": 75, "grammar": 90}})
        for _ in range(2):
            history = english_study_tui.read_skill_history(readme, date(2026, 12, 21), history)
        self.assertEqual(history, {"2026-12-21": {"speaking": 100, "grammar": 90}})

    def test_totals_keep_older_days_and_ignore_future_or_invalid_dates(self):
        panel = self.skill_panel({
            **SAMPLE_SKILLS, "2026-12-14": {"vocabulary": 900},
            "2026-12-22": {"vocabulary": 3600}, "2026-11-31": {"vocabulary": 1200},
        })
        group = panel.find("svg:g[@data-skill='vocabulary']", NS)
        labels = [n.text for n in group.findall("svg:text", NS)]
        self.assertNotIn("7d", labels)
        self.assertEqual(labels[-2:], ["Total", "3h 15m"])
        self.assertEqual(group.findtext("svg:text[@y='27'][@text-anchor='end']", namespaces=NS), "45.0%")

    def test_skill_panel_keeps_order_and_shared_scale(self):
        panel = self.skill_panel(SAMPLE_SKILLS)
        self.assertEqual(panel.get("transform"), "translate(0 412)")
        self.assertEqual(panel.find("svg:rect", NS).get("height"), "170")
        groups = panel.findall("svg:g[@data-skill]", NS)
        keys = [g.get("data-skill") for g in groups]
        self.assertEqual(keys, ["vocabulary", "speaking", "listening", "grammar"])
        headers = [[n.text for n in g.findall("svg:text[@y='27']", NS)] for g in groups]
        self.assertEqual(headers, [
            ["Vocabulary", "45.0%"], ["Speaking", "27.5%"], ["Listening", "17.5%"], ["Reading", "10.0%"],
        ])
        durations = [g.findtext("svg:text[@y='154'][@text-anchor='end']", namespaces=NS) for g in groups]
        self.assertEqual(durations, ["3h 00m", "1h 50m", "1h 10m", "0h 40m"])
        heights = {}
        for group in groups:
            bars = group.findall("svg:rect[@data-date]", NS)
            self.assertEqual([bar.get("data-date") for bar in bars], SKILL_DATES)
            for bar in bars:
                self.assertAlmostEqual(float(bar.get("y")) + float(bar.get("height")), 114)
            weekdays = [n.text for n in group.findall("svg:text[@y='130']", NS)]
            self.assertEqual(weekdays, ["Tu", "We", "Th", "Fr", "Sa", "Su", "Mo"])
            heights[group.get("data-skill")] = [float(bar.get("height")) for bar in bars]
        self.assertEqual(heights["vocabulary"][5], 75)
        self.assertAlmostEqual(heights["speaking"][5], 34.09, places=2)
        self.assertEqual(heights["speaking"][5], heights["listening"][5])

    def test_skill_panel_keeps_vocabulary_first_when_speaking_is_largest(self):
        panel = self.skill_panel({"2026-12-21": {"speaking": 90, "vocabulary": 30}})
        groups = panel.findall("svg:g[@data-skill]", NS)
        self.assertEqual([g.get("data-skill") for g in groups], ["vocabulary", "speaking", "listening", "grammar"])
        self.assertEqual(groups[0].findtext("svg:text[@y='154'][@text-anchor='end']", namespaces=NS), "<1m")
        title = groups[0].findtext("svg:rect[@data-date='2026-12-21']/svg:title", namespaces=NS)
        self.assertIn("2026-12-21", title)
        self.assertIn("<1m", title)
        self.assertIn("75.0%", list(groups[1].itertext()))
        self.assertIn("0.0%", list(groups[2].itertext()))
        self.assertIn("0h 00m", list(groups[2].itertext()))

    def test_github_stats_tui_includes_private_contributions_and_renders_svg(self):
        raw = {
            "login": "midori-suzune",
            "repositories_total": 35,
            "pull_requests_total": 18,
            "repositories": [
                {
                    "name": "app",
                    "stargazerCount": 3,
                    "languages": {
                        "edges": [
                            {"size": 3138, "node": {"name": "TypeScript"}},
                            {"size": 2888, "node": {"name": "Java"}},
                            {"size": 1794, "node": {"name": "JavaScript"}},
                            {"size": 1293, "node": {"name": "CSS"}},
                            {"size": 670, "node": {"name": "HTML"}},
                            {"size": 217, "node": {"name": "Python"}},
                        ]
                    },
                }
            ],
            "yearly_collections": [
                {
                    "year": 2025,
                    "totalCommitContributions": 300,
                    "restrictedContributionsCount": 700,
                    "totalPullRequestContributions": 10,
                    "contributionCalendar": {
                        "totalContributions": 1000,
                        "weeks": [
                            {
                                "contributionDays": [
                                    {"date": "2025-05-30", "contributionCount": 4},
                                    {"date": "2025-05-31", "contributionCount": 5},
                                    {"date": "2025-06-01", "contributionCount": 3},
                                    {"date": "2025-06-02", "contributionCount": 0},
                                ]
                            }
                        ],
                    },
                },
                {
                    "year": 2026,
                    "totalCommitContributions": 250,
                    "restrictedContributionsCount": 600,
                    "totalPullRequestContributions": 8,
                    "contributionCalendar": {
                        "totalContributions": 850,
                        "weeks": [
                            {
                                "contributionDays": [
                                    {"date": "2026-12-01", "contributionCount": 2},
                                    {"date": "2026-12-02", "contributionCount": 6},
                                    {"date": "2026-12-03", "contributionCount": 0},
                                ]
                            }
                        ],
                    },
                },
            ],
        }
        summary = generate_github_stats.summarize_stats(raw, today=date(2026, 12, 3))
        self.assertEqual(summary["total_commits"], 1850)
        self.assertEqual(summary["current_streak"], 2)
        self.assertEqual(summary["longest_streak"], 3)
        self.assertEqual(summary["top_languages"][0][0], "TypeScript")
        self.assertAlmostEqual(summary["top_languages"][0][1], 31.38, places=2)

        svg_text = generate_github_stats.render_svg(summary, theme_name="tokyonight")
        root = ET.fromstring(svg_text)
        self.assertEqual(root.attrib["width"], "860")
        self.assertEqual(root.attrib["height"], "274")
        joined = "\n".join("".join(node.itertext()) for node in root.findall(".//svg:text", NS))
        for expected in ("1,850", "2d", "3d", "35", "TypeScript", "Java", "31.4%"):
            self.assertIn(expected, joined)
        dot_circles = [
            node for node in root.findall(".//svg:circle", NS)
            if node.attrib.get("r") in ("1.15", "0.95")
        ]
        self.assertGreater(len(dot_circles), 200)


if __name__ == "__main__":
    unittest.main()
