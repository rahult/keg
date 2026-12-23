"""Checks the rules a page edit could break. Usage: python3 tools/check_site.py [site_dir]

version_lines  index.html keeps the two lines Scripts/stamp-site.sh rewrites.
film           a <video> waits to be pressed, has a poster and captions, and
               each file it plays exists and is at most 8 MB.
local_refs     every local src and href on the homepage and Keg Cloud page exists.
reduced_motion once story.js exists, a stylesheet answers prefers-reduced-motion.
install_steps  the pages with the Linux install steps name no version. Releases
               do not touch these pages, so a version there goes stale.
placeholders   no element still marked data-placeholder (pictures not yet taken
               from the recorded run). --draft reports them without failing.
"""
import pathlib, re, sys
from html.parser import HTMLParser

VERSION = re.compile(r"Keg \d+\.\d+\.\d+ · \d{1,2} [A-Z][a-z]+ \d{4}")
MAX_FILM = 8 * 1024 * 1024
PAGES = ("index.html", "keg-cloud.html")
INSTALL_PAGES = ("../README.md", "../docs/GETTING-STARTED.md", "docs/index.html")
FIXED_ARCHIVE = re.compile(r"keg-\d+\.\d+\.\d+-linux-\w+")


class Tags(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tags = []

    def handle_starttag(self, tag, attrs):
        self.tags.append((tag, dict(attrs)))


def tags(path):
    p = Tags()
    p.feed(path.read_text())
    return p.tags


def local(ref):
    return ref and not re.match(r"^(#|[a-z]+:|//)", ref)


def check(site):
    fails = []
    index = site / "index.html"
    n = len(VERSION.findall(index.read_text()))
    if n != 2:
        fails.append(("version_lines", f"found {n}, want 2"))

    for page in PAGES:
        for tag, a in tags(site / page):
            for key in ("src", "href", "poster"):
                ref = (a.get(key) or "").split("#")[0].split("?")[0]
                if local(ref) and not (site / ref).exists():
                    fails.append(("local_refs", f"{page}: {ref} does not exist"))

    all_tags = tags(index)
    for i, (tag, a) in enumerate(all_tags):
        if tag != "video":
            continue
        if a.get("preload") != "none":
            fails.append(("film", f'preload is {a.get("preload")!r}, want "none"'))
        if "autoplay" in a:
            fails.append(("film", "autoplay is set"))
        if not a.get("poster"):
            fails.append(("film", "poster is missing"))
        inner = []
        for t, b in all_tags[i + 1:]:
            if t == "video":
                break
            if t in ("source", "track"):
                inner.append((t, b))
        if not any(t == "track" and b.get("kind") == "captions" for t, b in inner):
            fails.append(("film", "captions track is missing"))
        for t, b in inner:
            f = site / (b.get("src") or "")
            if t == "source" and f.is_file() and f.stat().st_size > MAX_FILM:
                fails.append(("film", f"{b['src']} is over 8 MB"))

    css = "".join(f.read_text() for f in site.glob("*.css"))
    if (site / "story.js").exists() and "prefers-reduced-motion" not in css:
        fails.append(("reduced_motion", "story.js exists but no stylesheet has a prefers-reduced-motion block"))

    for page in INSTALL_PAGES:
        f = site / page
        for name in sorted(set(FIXED_ARCHIVE.findall(f.read_text()))) if f.is_file() else []:
            fails.append(("install_steps", f"{f.name} names {name}, which the next release will not have"))

    marks = [a["data-placeholder"] for page in PAGES for _, a in tags(site / page) if "data-placeholder" in a]
    if marks:
        fails.append(("placeholders", f"{len(marks)} left ({'; '.join(marks)})"))
    return fails


def main():
    args = [a for a in sys.argv[1:] if a != "--draft"]
    draft = "--draft" in sys.argv[1:]
    site = pathlib.Path(args[0] if args else "site")
    fails = check(site)
    if draft:
        for name, why in [f for f in fails if f[0] == "placeholders"]:
            print(f"note {name}: {why}")
        fails = [f for f in fails if f[0] != "placeholders"]
    for name, why in fails:
        print(f"FAIL {name}: {why}")
    if not fails:
        print("ok")
    sys.exit(1 if fails else 0)


if __name__ == "__main__":
    main()
