"""Tests for site/story.js on the real homepage, in headless Chrome.
Run: python3 -m unittest tools/test_story.py"""
import pathlib, re, shutil, subprocess, tempfile, unittest

SITE = pathlib.Path(__file__).resolve().parent.parent / "site"
CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"


def dom(page, *flags, budget=3000):
    p = subprocess.run([CHROME, "--headless", "--disable-gpu", "--window-size=1440,900",
                        f"--virtual-time-budget={budget}", *flags, "--dump-dom", page.as_uri()],
                       capture_output=True, text=True, timeout=60)
    return p.stdout


def html_classes(d):
    m = re.search(r'<html[^>]*class="([^"]*)"', d)
    return m.group(1).split() if m else []


class Story(unittest.TestCase):
    def test_page_loads_story_js(self):
        self.assertIn('<script src="story.js" defer></script>', (SITE / "index.html").read_text())

    def test_the_opening_stops_at_ship_until_a_person_approves(self):
        d = dom(SITE / "index.html", budget=10000)
        self.assertIn("js-anim", html_classes(d))
        self.assertRegex(d, r'class="stop\b[^"]*\bwaiting\b[^"]*" data-floor="ship"')
        self.assertNotIn("approved", html_classes(d))
        self.assertIn('data-out="host">nothing new yet</span>', d)

    def test_reduced_motion_never_hides_anything(self):
        d = dom(SITE / "index.html", "--force-prefers-reduced-motion")
        self.assertNotIn("js-anim", html_classes(d))

    def test_without_scripts_nothing_is_hidden(self):
        d = dom(SITE / "index.html", "--blink-settings=scriptEnabled=false")
        self.assertNotIn("js-anim", html_classes(d))

    def test_if_story_js_never_loads_the_page_shows_everything(self):
        tmp = pathlib.Path(tempfile.mkdtemp())
        try:
            shutil.copytree(SITE, tmp / "site", ignore=shutil.ignore_patterns("docs", "screenshots", "film"))
            (tmp / "site" / "story.js").unlink(missing_ok=True)
            d = dom(tmp / "site" / "index.html", budget=6000)
            self.assertNotIn("js-anim", html_classes(d))
        finally:
            shutil.rmtree(tmp)


if __name__ == "__main__":
    unittest.main()
