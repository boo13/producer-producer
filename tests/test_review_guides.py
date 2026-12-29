"""Offline guide review. Run with python3 -B tests/test_review_guides.py."""
import csv
import io
import runpy
import unittest
from datetime import timedelta
from pathlib import Path
from unittest.mock import patch

root = Path(__file__).resolve().parents[1]
audit = runpy.run_path(str(root / "tasks/review-guides.py"))
Edition, utc, summary = (audit[k] for k in ("Edition", "utc", "summary"))
start = "2026-12-29T04:00:00Z"
rechecked = "2026-12-29T16:30:00Z"
url = "https://employer.example/position?id=1"


def fixture(when=start, article="", href=url):
    return f"""<div id="edition" data-checked="{when}" hidden>
        <section><article {article}><h3><a href="{href}">Studio &amp; TV · Producer</a></h3></article></section>
        </div><nav><a href="/jobs/employers/">Employer searches</a></nav>"""


def read(markup, guide="producer"):
    page = Edition(guide)
    page.feed(markup)
    return page.finish()


class Guides(unittest.TestCase):
    def test_two_employer_links_in_one_article_remain_distinct(self):
        markup = fixture().replace("</article>", '<a href="' + url[:-1] + '2">New shift</a></article>')
        page = read(markup)
        self.assertEqual((page.cards, len(page.entries)), (1, 2))
        self.assertEqual(page.entries[url].caption, "Studio & TV · Producer")
        self.assertIn(url[:-1] + "2", page.entries)

    def test_overlapping_guides_keep_both_windows_and_review_once(self):
        entries = {"a": read(fixture(), "a"), "b": read(fixture(when=rechecked), "b")}
        rows = list(summary(entries, utc("2026-12-30T04:00:00Z")))
        self.assertEqual(len(rows), 1)
        self.assertEqual(rows[0][2:5], ["Due within 24 hours", "2026-12-31T04:00:00Z", 2])
        self.assertIn("a 2026-12-29T04:00:00Z", rows[0][-1])
        self.assertIn("b 2026-12-29T16:30:00Z", rows[0][-1])
        after = utc("2026-12-31T04:00:00Z")
        self.assertEqual(next(summary(entries, after))[2], "Review expired placement")
        self.assertGreater(entries["b"].entries[url].end, after)

    def test_clipped_deadline_and_separate_employer_check(self):
        for stop in ("2026-12-29T22:00:00Z", "2027-01-04T00:00:00Z"):
            markup = fixture(article=f'data-checked="{rechecked}" data-until="{stop}"')
            # This guide can switch from its dated examples to live pay data.
            markup = markup.replace('hidden>', 'hidden data-live-pay>')
            receipt = read(markup).entries[url]
            self.assertEqual(receipt.checked, utc(rechecked))
            self.assertEqual(receipt.end, min(utc(stop), utc(rechecked) + timedelta(hours=48)))
            self.assertEqual(next(summary({"p": read(markup)}, utc(start)))[2], "Future check")

    def test_malformed_or_unsafe_evidence_is_not_exported(self):
        for markup in (
            fixture(when="2026-02-30T00:00:00Z"), fixture(when="2026-12-01"),
            fixture(article='data-until="2026-12-28T06:00:00Z"'), fixture(article='data-checked=""'),
            fixture(article=f'data-checked="{rechecked}"'),
            fixture().replace(" hidden", ""), fixture().replace("</article>", ""), fixture().replace("</div>", ""),
            fixture().replace("/jobs/employers/", "/"), fixture().replace("Studio", "=HYPERLINK"),
            fixture(href="http://host.invalid/"), fixture(href="https://user@host.invalid/"),
            fixture(href="javascript:void(0)"), fixture(href=""), fixture().replace("</article>", '<a href="' + url + '">Same</a></article>'),
        ):
            with self.subTest(snippet=markup[:100]), self.assertRaises(ValueError):
                read(markup)

    def test_directory_and_board_point_to_the_correct_edition(self):
        directory = f'<a hidden href="/jobs/producer/" data-checked="{start}">Browse</a>'
        with patch.object(Path, "glob", return_value=[Path("jobs/producer/index.html")]):
            for stamp, parent, valid in [(start, start, True), (start, rechecked, False), (rechecked, start, False)]:
                board = "{ path: 'producer', label: 'Producer', checked: '" + stamp + "' }"
                with patch.object(Path, "read_text", side_effect=[fixture(), directory.replace(start, parent), board]):
                    if valid:
                        self.assertEqual(list(audit["inventory"](root)), ["producer"])
                    else:
                        with self.assertRaises(ValueError):
                            audit["inventory"](root)

    def test_export_is_local_and_has_one_row_per_direct_url(self):
        with patch("sys.argv", ["review-guides.py", "--at", start, "--csv"]), \
                patch("sys.stdout", new_callable=io.StringIO) as output:
            audit["main"]()
        records = list(csv.reader(io.StringIO(output.getvalue())))
        self.assertGreater(len(records), 1)
        self.assertTrue(all(len(r) == 6 for r in records))
        self.assertEqual(len(records) - 1, len({r[0] for r in records[1:]}))

    def test_published_editions_have_distinct_destinations_and_a_fallback(self):
        guides = audit["inventory"](root)
        self.assertIn("producer-openings", guides)
        for page in guides.values():
            self.assertTrue(page.entries and page.fallback and page.cards)
            self.assertGreaterEqual(len(page.entries), page.cards)


if __name__ == "__main__":
    unittest.main()
