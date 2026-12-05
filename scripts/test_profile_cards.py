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


class ProfileCardsTest(unittest.TestCase):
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
        self.assertEqual(root.attrib["height"], "412")

        joined = "\n".join("".join(node.itertext()) for node in root.findall(".//svg:text", NS))
        for expected in ("4h 59m", "366 words", "71 days", "Trúc Cơ", "77.5%", "Sep – Dec 2026", "vel", "Less", "More"):
            self.assertIn(expected, joined)

        cells = {
            node.attrib["data-date"]: node.attrib
            for node in root.findall(".//svg:rect", NS)
            if "data-date" in node.attrib
        }
        self.assertEqual(cells["2026-11-28"]["fill"], "#89c4f4")
        self.assertEqual(cells["2026-11-29"]["fill"], "#5b84d6")
        self.assertEqual(cells["2026-12-01"]["fill"], "#3b5994")
        self.assertEqual(cells["2026-12-02"]["fill"], "#283a5c")
        self.assertEqual(cells["2026-12-04"]["data-state"], "future")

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
