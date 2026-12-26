import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

from scripts import update_anime


def item(media_id):
    return {"updatedAt": media_id, "media": {
        "id": media_id,
        "title": {"english": f"Title {media_id}"},
        "siteUrl": f"https://anilist.co/manga/{media_id}",
    }}


class MangaBlockTest(unittest.TestCase):
    def test_query_requests_recent_manga_across_all_statuses(self):
        self.assertIn("Page(perPage: 4)", update_anime.QUERY)
        self.assertIn("type: MANGA, sort: UPDATED_TIME_DESC", update_anime.QUERY)
        self.assertNotIn("type: ANIME", update_anime.QUERY)
        self.assertNotIn("status", update_anime.QUERY)

    def test_four_most_recent_cards_and_youtube_cards_survive_update(self):
        manga = [item(index) for index in (2, 6, 5, 7, 4)]
        with tempfile.TemporaryDirectory() as directory:
            readme = Path(directory) / "README.md"
            assets = Path(directory) / "assets"
            with patch.object(update_anime, "create_card", return_value=b"card"):
                block, _ = update_anime.render_block(manga)
                readme.write_text(block.replace(
                    "<!-- BEGIN YOUTUBE-CARDS -->\n<!-- END YOUTUBE-CARDS -->",
                    "<!-- BEGIN YOUTUBE-CARDS -->\n<a href=\"https://youtube.com/watch?v=1\">Video</a>\n<!-- END YOUTUBE-CARDS -->",
                ))
                with patch.object(update_anime, "README", readme), \
                     patch.object(update_anime, "ASSETS", assets), \
                     patch.object(update_anime, "fetch_items", return_value=manga):
                    update_anime.main()

            updated = readme.read_text()
            manga_rows = updated.split('<p align="center">\n')[1].split("\n</p>")[0].split("\n<br />\n")
            self.assertEqual(len(manga_rows), 1)
            self.assertEqual(manga_rows[0].count('<img src="assets/'), 4)
            self.assertNotIn("assets/anime/", updated)
            self.assertEqual([line.split('src="')[1].split('"')[0] for line in manga_rows[0].splitlines()],
                             [f"assets/manga/{i}.png" for i in (7, 6, 5, 4)])
            self.assertIn('<a href="https://youtube.com/watch?v=1">Video</a>', updated)


if __name__ == "__main__":
    unittest.main()
