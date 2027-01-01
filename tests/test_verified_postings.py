"""Reopening and repost identity tests with public, synthetic data. No network."""
import runpy
import unittest
from copy import deepcopy
from datetime import date
from pathlib import Path

tools = runpy.run_path(str(Path(__file__).resolve().parents[1] / "tasks" / "verified-postings.py"))
checked = "2027-01-01T12:30:00Z"
day = date(2027, 1, 1)
old = dict(id=11, external_id="118", title="Producer", company_name="News", filter_status="pass",
           source="smartrecruiters", source_company="News3", is_active=True, posted_date="2026-12-18T15:00:00Z",
           url="https://jobs.smartrecruiters.com/News3/118-producer?oga=true")
later = {**old, "id": 12, "external_id": "126", "posted_date": "2026-12-31T19:45:00Z",
         "url": "https://jobs.smartrecruiters.com/News3/126-producer-night?oga=true", "title": "Producer (Nightside)"}
page = dict(id="126", name=later["title"], company={"identifier": "News3"}, jobId="job-4",
            refNumber="5148", releasedDate=later["posted_date"], active=True,
            postingUrl=later["url"].split("?")[0], applyUrl=later["url"])
issue = dict(id=11, checked=checked, url=old["url"], replacement=12, previous={**page, "id": "118"},
             latest=page, targetURL=page["postingUrl"], targetStatus=200)
missing = {**old, "id": 13, "external_id": "R-987", "source": "workday",
           "source_company": "official", "url": "https://careers.example.invalid/editing/job/R-987"}
control = "https://careers.example.invalid/production/job/R-321"
proof = dict(id=13, checked=checked, url=missing["url"], pageStatus=404, complete=True,
             indexURL="https://careers.example.invalid/en.xml", indexStatus=200,
             control=control, controlStatus=200, index=[control, "https://careers.example.invalid/news/job/R-765"])


def rows(listings=(old, later, missing), checks=(issue, proof)):
    return dict(tools["checked_rows"](listings, checks, day))


class EmployerLinkTest(unittest.TestCase):
    def test_same_requisition_even_if_description_and_target_changed(self):
        self.assertEqual(rows()[11]["replacement"], 12)
        self.assertEqual(rows()[11]["currentTitle"], later["title"])
        self.assertNotIn("replacement", rows()[13])
        self.assertNotIn("jobId", "".join(tools["render"](rows().items())))

    def test_title_alone_cannot_merge_similar_openings(self):
        for change in ({"refNumber": "5231"}, {"jobId": "sibling"}, {"jobId": ""}, {"id": "52"},
                       {"company": {"identifier": "News4"}}, {"active": False},
                       {"postingUrl": old["url"]}, {"name": "Producer (Dayside)"}, {"applyUrl": old["url"]},
                       {"releasedDate": old["posted_date"]}):
            with self.subTest(change=change), self.assertRaises(ValueError):
                rows(checks=[{**issue, "previous": {**issue["previous"], **change}}])
        for change in ({"source_company": "Other"}, {"id": 12, "filter_status": "fail"}, {"company_name": "News 5"}):
            with self.subTest(change=change), self.assertRaises(ValueError):
                rows([old, {**later, **change}], [issue])

    def test_an_index_is_corroboration_only(self):
        for detail in ({"pageStatus": 403}, {"pageStatus": 429}, {"pageStatus": 503},
                       {"indexStatus": 502}, {"complete": False}, {"controlStatus": 404},
                       {"index": [control]}, {"index": [*proof["index"], missing["url"]]},
                       {"index": [*proof["index"], "https://careers.example.invalid/new-slug/job/R%2D987"]},
                       {"indexURL": "https://other.example.invalid/index"}):
            with self.subTest(change=detail), self.assertRaises(ValueError):
                rows(checks=[{**proof, **detail}])

    def test_a_new_employer_signal_wins_even_after_a_repost(self):
        self.assertFalse(rows([old], [issue]))
        self.assertFalse(rows([{**old, "is_active": False}, later], [issue]))
        self.assertFalse(rows([old, {**later, "is_active": False}], [issue]))
        fresh = "2027-01-01T12:31:00Z"
        for field in ("employer_verified_at", "posted_date", "source_updated_at"):
            self.assertFalse(rows([{**missing, field: fresh}], [proof]))
        self.assertTrue(rows([{**missing, "last_updated": fresh}], [proof]))

    def test_conflicts_cannot_generate_a_new_link(self):
        for checks in ([proof, proof], [{**issue, "replacement": True}], [{**issue, "replacement": 11}],
                       [{**proof, "url": control}], [{**issue, "checked": "2026-12-31T12:30:00Z"}],
                       [{**issue, "checked": "2027-01-01T12:30:00"}], [{**issue, "targetStatus": 404}]):
            with self.subTest(case=checks[0]["id"]), self.assertRaises(ValueError):
                rows(checks=checks)
        with self.assertRaises(ValueError):
            rows([old, old, later], [issue])
        checks = deepcopy(issue)
        title = "</script><img onerror=alert(1)>"
        for item in ("previous", "latest"):
            checks[item]["name"] = title
        result = rows([old, {**later, "title": title}], [checks])
        self.assertNotIn("<", "".join(tools["render"](result.items())))


if __name__ == "__main__":
    unittest.main()
