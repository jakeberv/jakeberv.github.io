"""Check the production Pages output offline against the build's eligible records."""
from collections import defaultdict
from html.parser import HTMLParser
import json
from pathlib import Path
import sys
from urllib.parse import unquote, urljoin, urlsplit
import xml.etree.ElementTree as ET


class Page(HTMLParser):
    def __init__(self, file, base):
        super().__init__()
        self.base = base
        self.ids = set()
        self.links = []
        self.feeds = set()
        self.canonicals = []
        self.refresh = None
        self.noindex = False
        self.section = None
        self.papers = defaultdict(list)
        self.feed(file.read_text(encoding="utf-8"))
        self.close()

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if a.get("id"):
            self.ids.add(a["id"])
        if tag == "section":
            self.section = a.get("aria-labelledby")
        if tag == "a":
            if a.get("name"):
                self.ids.add(a["name"])
            if a.get("href"):
                href = urljoin(self.base, a["href"])
                self.links.append(href)
                if self.section and urlsplit(href).path.startswith("/publication/"):
                    self.papers[self.section].append(href)
        if tag == "link":
            if a.get("rel") == "canonical":
                self.canonicals.append(a.get("href"))
            if a.get("rel") == "alternate" and a.get("type") == "application/atom+xml":
                self.feeds.add(urljoin(self.base, a.get("href", "")))
        if tag == "meta":
            content = a.get("content", "")
            if a.get("http-equiv", "").lower() == "refresh":
                self.refresh = urljoin(self.base, content.partition("=")[2].strip())
            if a.get("name", "").lower() == "robots" and "noindex" in content.lower():
                self.noindex = True

    def handle_endtag(self, tag):
        if tag == "section":
            self.section = None


def route(path, files):
    name = unquote(path).lstrip("/")
    if not name or name.endswith("/"):
        return name + "index.html"
    if name in files or name + ".html" in files:
        return name if name in files else name + ".html"
    return name + "/index.html"


def validate(root, origin, records):
    errors = []
    host = urlsplit(origin).netloc
    files = {p.relative_to(root).as_posix() for p in root.rglob("*") if p.is_file()}
    pages = {}
    for name in sorted(files):
        if name.endswith(".html"):
            base = origin + "/" + name
            if base.endswith("/index.html"):
                base = base[:-len("index.html")]
            pages[name] = Page(root / name, base)

    for name, page in pages.items():
        for href in page.links:
            url = urlsplit(href)
            # The package documentation has its own deployment.
            if url.netloc != host or url.path.startswith("/bifrost/"):
                continue
            target = route(url.path, files)
            fragment = unquote(url.fragment)
            if target not in files:
                errors.append(f"{name}: missing target {href}")
            elif target in pages and fragment and fragment.lower() != "top" and fragment not in pages[target].ids:
                errors.append(f"{name}: missing fragment {href}")

    sitemap = ET.parse(root / "sitemap.xml")
    locations = set()
    for item in sitemap.findall("{http://www.sitemaps.org/schemas/sitemap/0.9}url"):
        href = item.findtext("{*}loc", "").strip()
        url = urlsplit(href)
        name = route(url.path, files)
        if href in locations:
            errors.append(f"duplicate sitemap URL {href}")
        locations.add(href)
        if not href.startswith(origin + "/") or url.fragment or url.query or name not in files:
            errors.append(f"invalid sitemap URL {href}")
        elif name in pages:
            page = pages[name]
            if name == "404.html" or page.refresh or page.noindex or page.canonicals != [href]:
                errors.append(f"noncanonical or excluded sitemap URL {href}")
        elif not name.lower().endswith(".pdf"):
            errors.append(f"unexpected sitemap file {name}")

    if origin + "/tags/" not in locations:
        errors.append("topic archive missing from sitemap")

    topics = defaultdict(list)
    eligible = {}
    for item in records:
        href = origin + item["url"]
        if (href in locations) != item["eligible"]:
            errors.append(f"sitemap eligibility mismatch {href}")
        if not item["eligible"]:
            continue
        eligible[href] = item
        for alias in item["aliases"]:
            page = pages.get(alias)
            if not page or page.refresh != href or page.canonicals != [href] or href not in page.links:
                errors.append(f"incorrect redirect {alias} to {href}")
        if item["collection"] == "publications":
            page = pages[item["route"]]
            for tag in item["tags"]:
                topics[tag].append(href)
                if origin + "/tags/#" + tag not in page.links:
                    errors.append(f"missing topic link {tag} on {href}")

    archive = pages["tags/index.html"]
    for tag in topics.keys() | archive.papers.keys():
        actual = archive.papers[tag]
        if sorted(actual) != sorted(topics[tag]) or origin + "/tags/#" + tag not in archive.links:
            errors.append(f"incorrect topic archive for {tag}")

    atom = "{http://www.w3.org/2005/Atom}"
    home = pages["index.html"]
    shared_ids = {}
    shared_urls = {}
    for file, collection in [("feed.xml", None), ("feed/news.xml", "news"),
                             ("feed/publications.xml", "publications")]:
        feed = ET.parse(root / file)
        address = origin + "/" + file
        if feed.findtext(atom + "id") != address or address not in home.feeds or address not in home.links:
            errors.append(f"{file}: missing feed discovery or incorrect feed ID")
        expected = {url: item["date"] for url, item in eligible.items()
                    if not collection or item["collection"] == collection}
        ids, urls, dates = set(), set(), []
        for entry in feed.findall(atom + "entry"):
            link = entry.find(atom + "link[@rel='alternate']")
            href = link.get("href") if link is not None else None
            uid = entry.findtext(atom + "id", "").strip()
            if (not uid or uid in ids or shared_ids.setdefault(href, uid) != uid
                    or shared_urls.setdefault(uid, href) != href):
                errors.append(f"{file}: missing, duplicate or inconsistent entry ID for {href}")
            if href in urls or href not in expected or href not in locations:
                errors.append(f"{file}: duplicate or ineligible entry {href}")
            else:
                dates.append(expected[href])
            ids.add(uid)
            urls.add(href)
        # Records with the same publication date may tie at the feed boundary.
        if dates != sorted(expected.values(), reverse=True)[:10 if collection else 20]:
            errors.append(f"{file}: expected latest eligible entries in descending date order")

    if errors:
        raise SystemExit("\n".join(dict.fromkeys(errors)))
    print(f"Verified {len(locations)} sitemap URLs, three Atom feeds, {len(topics)} topics and local links.")


if __name__ == "__main__":
    validate(Path(sys.argv[1]), **json.load(sys.stdin))
