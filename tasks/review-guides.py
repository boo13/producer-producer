"""Group direct application links by earliest review time. Offline, read only."""
import argparse
import csv
import re
import sys
from collections import defaultdict
from datetime import datetime, timedelta, timezone
from html.parser import HTMLParser
from pathlib import Path
from typing import NamedTuple
from urllib.parse import urlsplit

ROOT = Path(__file__).resolve().parents[1]
WINDOW = timedelta(hours=48)


def utc(s):
    # Use the same unambiguous timestamps across HTML and browser code.
    if not isinstance(s, str) or not re.fullmatch(r"\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ", s):
        raise ValueError(f"Use a UTC timestamp like 2026-12-29T12:00:00Z, got {s!r}")
    return datetime.fromisoformat(s[:-1] + "+00:00")


def stamp(t):
    return t.strftime("%Y-%m-%dT%H:%M:%SZ")


class Check(NamedTuple):
    guide: str
    url: str
    checked: datetime
    end: datetime
    caption: str


class Edition(HTMLParser):
    """An article can hold two distinct requisitions, even with one heading."""

    def __init__(self, guide):
        super().__init__()
        self.guide = guide
        self.checked = self.start = self.end = None
        self.depth = 0
        self.entries = {}
        self.dates = {}
        self.links = []
        self.text = None
        self.cards = 0
        self.fallback = self.live = False

    def handle_starttag(self, tag, attrs):
        fields = dict(attrs)
        if tag == "a":
            href = fields.get("href", "")
            if href == "/jobs/employers/" and not self.depth:
                self.fallback = True
            if "data-checked" in fields and not self.depth:
                if href in self.dates or "hidden" not in fields:
                    raise ValueError(f"Repeated or initially visible dated link: {href}")
                self.dates[href] = utc(fields["data-checked"])
            if self.start is not None:
                if self.text is not None or href in self.entries:
                    raise ValueError(f"Duplicate link in {self.guide}: {href}")
                url = urlsplit(href)
                if (url.scheme != "https" or not url.hostname or url.username is not None
                        or url.fragment or any(c.isspace() for c in href)):
                    raise ValueError(f"Expected a public HTTPS application link in {self.guide}")
                self.links.append(href)
                self.text = []
        if fields.get("id") == "edition":
            if tag != "div" or self.checked is not None or "hidden" not in fields:
                raise ValueError(f"Missing hidden state or duplicate edition in {self.guide}")
            self.checked = utc(fields.get("data-checked", ""))
            self.live = "data-live-pay" in fields
            self.depth = 1
        elif tag == "div" and self.depth:
            self.depth += 1
        elif tag == "article" and self.depth:
            if self.start is not None:
                raise ValueError(f"Nested positions in {self.guide}")
            self.cards += 1
            self.start = utc(fields["data-checked"]) if "data-checked" in fields else self.checked
            self.end = self.start + WINDOW
            if "data-until" in fields:
                self.end = min(self.end, utc(fields["data-until"]))
            if not self.live and self.end > self.checked + WINDOW:
                raise ValueError(f"Article outlives its directory link in {self.guide}")
            if self.end <= self.start:
                raise ValueError(f"Closing time before verification in {self.guide}")
            self.links = []

    def handle_data(self, s):
        if self.text is not None:
            self.text.append(s)

    def handle_endtag(self, tag):
        if tag == "a" and self.text is not None:
            name = " ".join("".join(self.text).split())
            if not name or name.startswith(("=", "+", "-", "@")):
                raise ValueError(f"Missing or unsafe link label in {self.guide}")
            url = self.links[-1]
            self.entries[url] = Check(self.guide, url, self.start, self.end, name)
            self.text = None
        elif tag == "article" and self.depth:
            if self.start is None or not self.links or self.text is not None:
                raise ValueError(f"Incomplete article in {self.guide}")
            self.start = self.end = None
        elif tag == "div" and self.depth:
            self.depth -= 1

    def finish(self):
        self.close()
        if self.depth or self.start or self.text is not None:
            raise ValueError(f"Incomplete markup in {self.guide}")
        if self.checked and (not self.entries or not self.fallback):
            raise ValueError(f"Missing employer links or expiry fallback in {self.guide}")
        return self

def read_page(path):
    parser = Edition(path.parent.name)
    try:
        parser.feed(path.read_text(encoding="utf-8"))
        return parser.finish()
    except ValueError as exc:
        raise ValueError(f"{path}: {exc}") from exc


def inventory(root):
    jobs = root / "jobs"
    pages = [read_page(f) for f in sorted(jobs.glob("*/index.html"))]
    guides = {p.guide: p for p in pages if p.checked}
    if not guides:
        raise ValueError("No dated guides found")
    # The pay guide switches to live results when available, so its directory link is permanent.
    directory = read_page(jobs / "index.html")
    expected = {f"/jobs/{name}/": p.checked for name, p in guides.items() if not p.live}
    if directory.dates != expected:
        raise ValueError("Dated directory links and guide checks disagree")
    source = (root / "js/list.js").read_text(encoding="utf-8")
    for ref in re.findall(r"\{[^{}]*\bpath:\s*[^{}]+\}", source):
        name = re.search(r"""\bpath:\s*["']([\w-]+)["']""", ref)
        check = re.search(r"""\bchecked:\s*["']([^"']+)["']""", ref)
        if check and (not name or name[1] not in guides or guides[name[1]].checked != utc(check[1])):
            raise ValueError("Board link and guide use different dates")
        if name and f"/jobs/{name[1]}/" in expected and not check:
            raise ValueError(f"Undated board link to {name[1]}")
    return guides


def summary(guides, now):
    """Retain each appearance. The first deadline makes a URL due for review."""
    groups = defaultdict(list)
    for guide in guides.values():
        for link, check in guide.entries.items():
            groups[link].append(check)
    for jobs in groups.values():
        jobs.sort(key=lambda row: (row.end, row.guide))
    next_day = now + timedelta(days=1)
    for url, jobs in sorted(groups.items(), key=lambda item: (item[1][0].end, item[0])):
        first = jobs[0]
        if first.end <= now:
            status = "Review expired placement"
        elif any(j.checked > now for j in jobs):
            status = "Future check"
        else:
            status = "Due within 24 hours" if first.end <= next_day else "Later"
        yield [url, first.caption, status, stamp(first.end), len(jobs),
               " | ".join(f"{j.guide} {stamp(j.checked)} to {stamp(j.end)}" for j in jobs)]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--at", help="UTC time for a repeatable review (e.g. 2026-12-29T13:00:00Z)")
    parser.add_argument("--csv", action="store_true", help="Print one row per distinct employer URL")
    args = parser.parse_args()
    try:
        now = utc(args.at) if args.at else datetime.now(timezone.utc)
        guides = inventory(ROOT)
        rows = list(summary(guides, now))
    except (OSError, ValueError) as exc:
        parser.error(str(exc))
    if args.csv:
        writer = csv.writer(sys.stdout, lineterminator="\n")
        writer.writerow(["Employer URL", "Link text", "Review as of " + stamp(now),
                         "First static cutoff UTC", "Appearances", "Guide and check windows UTC"])
        writer.writerows(rows)
        return
    print(f"Static links at {stamp(now)}. No employer requests. Live pay results are separate.")
    print(f"{len(guides)} guides, {sum(p.cards for p in guides.values())} cards, "
          f"{sum(r[4] for r in rows)} links to {len(rows)} different destinations.")
    print(f"{sum(r[4] > 1 for r in rows)} destinations appear in multiple guides. Review each once.")
    for guide in sorted(guides.values(), key=lambda p: min(c.end for c in p.entries.values())):
        checks = guide.entries.values()
        print(f"{guide.guide:22} {sum(c.checked <= now < c.end for c in checks):2}/{len(checks):2} in window"
              f"    first cutoff {stamp(min(c.end for c in checks))}")
    print("A cutoff ends a dated display window. It does not confirm the employer has closed the job.")
    print("Use --csv for all locations to update. Never advance a check without new evidence.")


if __name__ == "__main__":
    main()
