"""Rebuild the optional display-only calendar from one verified employer export.

Usage: python3 tasks/verified-dates.py public-rows.json employer-receipts.json --as-of YYYY-MM-DD
Both inputs are lists. Receipts contain the public role ID, URL, source, board, employer,
title, employer ID (externalId), posted, checked (UTC) and day (YYYY-MM-DD). Only a
single firm closing day confirmed on the exact public employer record qualifies.
Omit rolling review, priority dates, countdowns, date ranges and guessed time zones.
Never export applicant information. The site loads ordinary static JS, with no build.
"""
import argparse
import json
from collections import Counter
from datetime import date, datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

START, END = "        // generated dates start\n", "        // generated dates end\n"
SCRIPT = Path(__file__).resolve().parents[1] / "js" / "availability.js"


def utc(value):
    if not isinstance(value, str) or "T" not in value:
        raise ValueError("expected an ISO employer timestamp")
    timestamp = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if timestamp.tzinfo is None:
        raise ValueError("evidence timestamps must include a zone")
    return timestamp.astimezone(timezone.utc)


def checked_rows(jobs, receipts, today):
    ids = Counter(j["id"] for j in jobs)
    proofs = Counter(p["id"] for p in receipts)
    postings = {j["id"]: j for j in jobs}
    for receipt in sorted(receipts, key=lambda r: r["id"]):
        key = receipt["id"]
        job = postings.get(key)
        if not job or job.get("is_active") is not True or job.get("closing_date") or job.get("closing_at"):
            continue
        if ids[key] != 1 or proofs[key] != 1:
            raise ValueError(f"Conflicting evidence for {key}")
        link = urlsplit(receipt["url"])
        text = {field: receipt[field] for field in ("url", "externalId", "source", "board", "title", "employer")}
        identity = {
            "url": job["url"], "externalId": str(job["external_id"]), "source": job["source"],
            "board": job["source_company"], "title": job["title"], "employer": job["company_name"],
        }
        if not all([type(key) is int and key > 0, job["external_id"] is not None, text == identity,
                    all(isinstance(s, str) and s.strip() for s in text.values()),
                    link.scheme == "https", link.hostname, link.username is None, not link.fragment,
                    isinstance(job.get("posted_date"), str) and receipt["posted"] == job["posted_date"][:10]]):
            raise ValueError(f"Requisition identity mismatch for {key}")
        observed = utc(receipt["checked"])
        closing = date.fromisoformat(receipt["day"])
        posted = date.fromisoformat(receipt["posted"])
        if closing < today:
            continue
        if closing.isoformat() != receipt["day"] or not posted <= observed.date() <= today:
            raise ValueError(f"Unconfirmed calendar day for {key}")
        if not posted <= closing or (closing - posted).days > 120:
            raise ValueError(f"Implausible calendar window for {key}")
        if any(utc(job[k]) > observed for k in ("employer_verified_at", "source_updated_at", "posted_date") if job.get(k)):
            continue
        yield key, {**text, "posted": posted.isoformat(), "day": closing.isoformat(),
                    "checked": observed.isoformat(timespec="milliseconds").replace("+00:00", "Z")}


def js(value):
    return json.dumps(value, ensure_ascii=True, separators=(", ", ": ")).replace("<", r"\u003c")


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("listings", type=Path)
    parser.add_argument("checks", type=Path)
    parser.add_argument("--as-of", type=date.fromisoformat, required=True)
    args = parser.parse_args()
    jobs, checks = (json.loads(p.read_text(encoding="utf-8")) for p in (args.listings, args.checks))
    output = []
    for key, receipt in checked_rows(jobs, checks, args.as_of):
        lines = [f"        [{key}, {{"]
        for name, value in receipt.items():
            lines.append("            " + name + ": " + js(value) + ",")
        output.append("\n".join([*lines, "        }],\n"]))
    original = SCRIPT.read_text(encoding="utf-8")
    if original.count(START) != 1 or original.count(END) != 1:
        raise ValueError("Check calendar boundaries")
    before, rest = original.split(START)
    after = rest.split(END)[1]
    SCRIPT.write_text(before + START + "".join(output) + END + after, encoding="utf-8")
    print("Employer calendar days:", len(output))


if __name__ == "__main__":
    main()
