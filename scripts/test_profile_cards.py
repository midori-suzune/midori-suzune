import sys
import unittest
import xml.etree.ElementTree as ET
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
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
        self.assertIn("Linux", joined)
        self.assertNotIn("daily driver", joined)
        self.assertNotIn("AniList", joined)
        self.assertNotIn("streak", joined)
        self.assertIn("Langs", joined)
        self.assertIn("Java · TS · JS", joined)
        self.assertNotIn("HTML/CSS", joined)
        self.assertIn("Stack", joined)
        self.assertIn("Focus", joined)
        self.assertIn("Coding · English · AI Agents", joined)
        self.assertIn("SpringBoot", joined)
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

        labels = [
            node.text
            for node in root.findall(".//svg:text", NS)
            if node.attrib.get("class") == "lbl"
        ]
        self.assertEqual(len(labels), 26)
        self.assertIn("SpringBoot", labels)
        self.assertIn("LazyVim", labels)
        self.assertIn("IntelliJ IDEA", labels)
        self.assertNotIn("Spring", labels)
        for tool in ("OpenCode", "T3 Code", "OpenChamber", "Antigravity", "Codex"):
            self.assertIn(tool, labels)

        icon_svgs = root.findall(".//svg:svg", NS)
        self.assertEqual(len(icon_svgs), 26)


if __name__ == "__main__":
    unittest.main()
