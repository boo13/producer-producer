"""Offline receipt controls. Run with python3 -B tests/test_verified_dates.py."""
import runpy
import unittest
from datetime import date
from pathlib import Path

task = runpy.run_path(str(Path(__file__).resolve().parents[1] / "tasks" / "verified-dates.py"))
today = date(2026, 12, 29)
job = dict(id=7, url="https://example.invalid/job/AB", external_id="AB", title="Producer",
           company_name="A & B", source="workday", source_company="studio",
           posted_date="2026-12-15T00:00:00Z", is_active=True)
receipt = dict(id=7, url=job["url"], externalId="AB", title=job["title"], employer=job["company_name"],
               source=job["source"], board=job["source_company"], posted="2026-12-15",
               checked="2026-12-29T02:03:04-05:00", day="2027-01-05")


def rows(jobs=(job,), checks=(receipt,), as_of=today):
    return list(task["checked_rows"](jobs, checks, as_of))


class CalendarTests(unittest.TestCase):
    def test_inclusive_display_day_with_utc_evidence(self):
        [(key, result)] = rows(as_of=date(2027, 1, 5))
        self.assertEqual(key, 7)
        self.assertEqual({"id": key, **result}, {**receipt, "checked": "2026-12-29T07:03:04.000Z"})
        self.assertFalse(rows(as_of=date(2027, 1, 6)))
        self.assertNotIn("<", task["js"]("</script>"))

    def test_published_calendar_or_new_employer_signal_wins(self):
        self.assertFalse(rows([]))
        for patch in ({"is_active": False}, {"id": 8}, {"closing_date": "2027-01-06"},
                      {"closing_at": "2027-01-05T04:59:00Z"}, {"source_updated_at": "2026-12-29T08:00:00Z"},
                      {"employer_verified_at": "2026-12-29T07:03:05Z"}):
            with self.subTest(patch=patch):
                self.assertFalse(rows([{**job, **patch}]))
        self.assertTrue(rows([{**job, "last_updated": "2026-12-29T15:00:00Z"}]))

    def test_conflicts_and_ambiguous_identities_stop_generation(self):
        for change in ("externalId", "source", "title", "employer", "board", "url", "posted"):
            with self.subTest(field=change), self.assertRaises(ValueError):
                rows(checks=[{**receipt, change: "Another requisition"}])
        with self.assertRaises(ValueError):
            rows([job, job])
        with self.assertRaises(ValueError):
            rows(checks=[receipt, receipt])
        for url in ("http://example.invalid/job/AB", "https://name@example.invalid/job/AB", "https://example.invalid/#aux"):
            with self.subTest(url=url), self.assertRaises(ValueError):
                rows([{**job, "url": url}], [{**receipt, "url": url}])

    def test_incomplete_times_and_impossible_dates_stop_generation(self):
        for change in ({"checked": "2026-12-29T01:00:00"}, {"checked": "2026-12-30T00:00:00Z"},
                       {"checked": "2026-12-14T23:59:00Z"}, {"day": "2027-02-29"},
                       {"day": "20270105"}, {"day": "2028-01-05"}, {"day": "Until filled"}):
            with self.subTest(change=change), self.assertRaises(ValueError):
                rows(checks=[{**receipt, **change}])


if __name__ == "__main__":
    unittest.main()
