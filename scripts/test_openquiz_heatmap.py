import importlib.util
import unittest
from datetime import date
from pathlib import Path
from xml.etree import ElementTree as ET


ROOT = Path(__file__).resolve().parent
NS = {"svg": "http://www.w3.org/2000/svg"}


class OpenQuizHeatmapTest(unittest.TestCase):
    def render(self, archive, today):
        spec = importlib.util.spec_from_file_location("heatmap", ROOT / "openquiz_heatmap.py")
        module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(module)
        return ET.fromstring(module.build(archive, today))

    def cells(self, svg):
        return {cell.attrib["data-date"]: cell for cell in svg.findall('.//svg:rect[@data-date]', NS)}

    def test_four_month_window_includes_current_month_and_survives_new_year(self):
        archive = {"2026-10-31": [60, 42], "2027-01-01": [12, 104]}
        svg = self.render(archive, date(2027, 1, 2))
        cells = self.cells(svg)
        self.assertEqual((min(cells), max(cells), len(cells)), ("2026-10-01", "2027-01-31", 123))
        self.assertEqual(cells["2026-10-31"].attrib["data-words"], "42")
        self.assertEqual(cells["2027-01-01"].attrib["data-words"], "104")
        self.assertIn("Oct 2026 – Jan 2027", " ".join(svg.itertext()))
        self.assertEqual(archive["2026-10-31"], [60, 42])

    def test_color_boundaries_unknown_and_future_are_distinct(self):
        counts = [0, 1, 25, 26, 50, 51, 100, 101]
        archive = {f"2026-11-{i + 1:02}": [0, words] for i, words in enumerate(counts)}
        archive["2026-12-02"] = [60, 999]  # Future values must never color a cell.
        cells = self.cells(self.render(archive, date(2026, 12, 1)))
        colors = [cells[f"2026-11-{i + 1:02}"].attrib["fill"] for i in range(8)]
        self.assertEqual(colors, ["#161b22", "#163525", "#163525", "#245b37", "#245b37", "#3e8455", "#3e8455", "#7de39d"])
        self.assertEqual(cells["2026-11-09"].attrib["data-state"], "unknown")
        self.assertEqual(cells["2026-12-02"].attrib["data-state"], "future")
        self.assertEqual(cells["2026-12-02"].attrib["fill"], "#0d1117")
        self.assertNotIn("data-words", cells["2026-12-02"].attrib)

    def test_monday_columns_leap_day_and_compact_static_output(self):
        svg = self.render({}, date(2028, 2, 1))
        cells = self.cells(svg)
        self.assertIn("2028-02-29", cells)
        monday, sunday, next_monday = (cells[d].attrib for d in ("2028-01-03", "2028-01-09", "2028-01-10"))
        self.assertEqual(monday["x"], sunday["x"])
        self.assertEqual(float(sunday["y"]) - float(monday["y"]), 156)
        self.assertEqual(float(next_monday["x"]) - float(monday["x"]), 26)
        self.assertEqual(monday["width"], "18")
        self.assertEqual(svg.attrib["width"], "600")
        self.assertEqual(svg.attrib["height"], "300")
        border = svg.find('svg:rect', NS)
        self.assertEqual(border.attrib["stroke-width"], "0.7")
        visible = " ".join(node.text or "" for node in svg.findall('.//svg:text', NS))
        for label in ("Words per day", "0", "1–25", "26–50", "51–100", "101+"):
            self.assertIn(label, visible)
        self.assertNotIn("Mon", visible)
        self.assertEqual(svg.findall('.//svg:script', NS), [])


if __name__ == "__main__":
    unittest.main()
