"""Review employer link changes offline, without overwriting saves or calling an API.

    python3 -B tasks/verified-postings.py feed.json checks.json --as-of YYYY-MM-DD

Use public feed rows and reviewed same-day observations only. A SmartRecruiters
check includes the original and replacement public posting responses, a working
canonical target and its board ID. A broken link needs a direct 404/410, a complete
official index of the same origin and a functioning indexed control posting.
Neither a block nor an omitted row is proof. Do not include application data,
account information, credentials or tracking parameters in the evidence.

Only the board identity, display text and date are emitted. Review the diff and
update the script versions in both HTML entry points before deploying.
"""
import argparse
from collections import Counter
from datetime import date, datetime, timezone
import json
from pathlib import Path
import re
from urllib.parse import unquote, urlsplit

SCRIPT = Path(__file__).resolve().parents[1] / "js" / "availability.js"
START = "        // generated link checks start\n"
END = "        // generated link checks end\n"


def utc(value):
    if not isinstance(value, str) or "T" not in value:
        raise ValueError("Expected a timestamp")
    instant = datetime.fromisoformat(value.replace("Z", "+00:00"))
    if not instant.tzinfo:
        raise ValueError("Employer checks need a time zone")
    return instant.astimezone(timezone.utc)


def link(value):
    if not isinstance(value, str) or re.search(r"[\s\\]", value):
        raise ValueError("Invalid employer URL")
    url = urlsplit(value)
    if url.scheme != "https" or not url.hostname or url.netloc != url.hostname or url.fragment:
        raise ValueError("Expected a public HTTPS link")
    return url


def current(job, checked):
    return job["is_active"] is True and all(
        utc(job[field]) <= checked
        for field in ("employer_verified_at", "source_updated_at", "posted_date")
        if job.get(field)
    )


def repost(old, new, proof, checked):
    # Different publications of one requisition can carry different shift,
    # pay and location details. Never match two shifts on title alone.
    board = old["source_company"]
    if not new or new["id"] == old["id"] or not current(new, checked):
        return None
    if (old["source"] != "smartrecruiters" or new["source"] != old["source"]
            or new["source_company"] != board or new["company_name"] != old["company_name"]
            or new["filter_status"] not in ("pass", "exception")):
        raise ValueError("Replacement is not on the same public board")
    first, second = proof["previous"], proof["latest"]
    before, after = old["external_id"], new["external_id"]
    target = link(new["url"])
    if not all([
        first["id"] == before, second["id"] == after, before != after,
        all(isinstance(ref, str) and ref.isdecimal() for ref in (before, after)),
        link(old["url"]).hostname == target.hostname == "jobs.smartrecruiters.com",
        link(old["url"]).path.startswith(f"/{board}/{before}-"),
        target.path.startswith(f"/{board}/{after}-"),
        proof["targetStatus"] == 200, proof["targetURL"] == second["postingUrl"],
        utc(old["posted_date"]) < utc(new["posted_date"]) <= checked,
    ]):
        raise ValueError("Only a later public SmartRecruiters posting is eligible")
    for key in ("jobId", "refNumber"):
        if not isinstance(first[key], str) or not first[key].strip() or first[key] != second[key]:
            raise ValueError("Different employer requisitions")
    for item in (first, second):
        if not all([
            item["company"]["identifier"] == board, item["active"] is True,
            item["name"] == new["title"], item["applyUrl"] == new["url"],
            item["postingUrl"] == target._replace(query="").geturl(),
            utc(item["releasedDate"]) == utc(new["posted_date"]),
        ]):
            raise ValueError("The two employer records must point to the same new publication")
    return {"status": "reissued", "replacement": new["id"], "currentTitle": new["title"]}


def missing(job, proof):
    # The missing URL is independently confirmed against a healthy same-site
    # index. A block, a timeout or a partial result says nothing about a link.
    page = link(job["url"])
    control = proof["control"]
    index = proof["index"]
    if not all([
        proof["pageStatus"] in (404, 410), proof["indexStatus"] == 200,
        proof["controlStatus"] == 200, proof["complete"] is True,
        page.netloc == link(control).netloc == link(proof["indexURL"]).netloc,
        isinstance(index, list), control in index, len(set(index)) > 1,
        control != job["url"], job["external_id"] in unquote(page.path).split("/"),
        all(link(url).netloc == page.netloc and "/job/" in link(url).path for url in index),
        not any(job["external_id"].casefold() in unquote(url).casefold() for url in index),
    ]):
        raise ValueError("Incomplete or conflicting employer link checks")
    return {"status": "unreachable"}


def checked_rows(jobs, proofs, as_of):
    listings = {job["id"]: job for job in jobs}
    counts = Counter(check["id"] for check in proofs)
    if len(listings) != len(jobs) or any(type(key) is not int or key < 1 for key in listings):
        raise ValueError("Feed identities must be unique public IDs")
    for item in sorted(proofs, key=lambda p: p["id"]):
        key = item["id"]
        if type(key) is not int or counts[key] != 1:
            raise ValueError("Conflicting checks for the same role")
        observed = utc(item["checked"])
        if observed.date() != as_of:
            raise ValueError("Review each posting change on the date of publication")
        job = listings.get(key)
        if not job or not current(job, observed):
            continue
        identity = dict(url=job["url"], externalId=job["external_id"], source=job["source"],
                        board=job["source_company"], title=job["title"], employer=job["company_name"])
        link(job["url"])
        if not all(isinstance(s, str) and s.strip() for s in identity.values()) or item["url"] != job["url"]:
            raise ValueError("Incomplete or changed job identity")
        if "replacement" in item:
            target = item["replacement"]
            if type(target) is not int or target in counts or target == key:
                raise ValueError("Ambiguous or chained posting change")
            update = repost(job, listings.get(target), item, observed)
            if not update:
                continue
        else:
            update = missing(job, item)
        yield key, {
            **identity, "posted": utc(job["posted_date"]).date().isoformat(),
            "checked": observed.isoformat(timespec="milliseconds").replace("+00:00", "Z"), **update,
        }


def render(rows):
    for key, fields in rows:
        yield f"        [{key}, {{\n"
        for name, value in fields.items():
            data = json.dumps(value, ensure_ascii=True).replace("<", r"\u003c")
            yield f"            {name}: {data},\n"
        yield "        }],\n"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("listings", type=Path)
    parser.add_argument("checks", type=Path)
    parser.add_argument("--as-of", type=date.fromisoformat, required=True)
    args = parser.parse_args()
    jobs, proofs = (json.loads(file.read_text(encoding="utf-8")) for file in (args.listings, args.checks))
    output = list(checked_rows(jobs, proofs, args.as_of))
    text = SCRIPT.read_text(encoding="utf-8")
    if text.count(START) != 1 or text.count(END) != 1 or text.index(END) < text.index(START):
        raise ValueError("Invalid application check boundaries")
    before, rest = text.split(START)
    SCRIPT.write_text(before + START + "".join(render(output)) + END + rest.split(END)[1], encoding="utf-8")
    print("Verified application changes:", len(output))


if __name__ == "__main__":
    main()
