"""Tests for check_site.py. Run: python3 -m unittest tools/test_check_site.py"""
import pathlib, shutil, subprocess, sys, tempfile, unittest

HERE = pathlib.Path(__file__).resolve().parent
SITE = HERE.parent / "site"
FIXTURE = HERE / "fixtures" / "site"
CHECK = HERE / "check_site.py"


def run(site, *flags):
    p = subprocess.run([sys.executable, str(CHECK), str(site), *flags], capture_output=True, text=True)
    return p.returncode, p.stdout + p.stderr


class CheckSite(unittest.TestCase):
    def setUp(self):
        self.tmp = pathlib.Path(tempfile.mkdtemp())
        self.site = self.tmp / "site"
        shutil.copytree(FIXTURE, self.site)

    def tearDown(self):
        shutil.rmtree(self.tmp)

    def edit(self, name, old, new):
        f = self.site / name
        text = f.read_text()
        self.assertIn(old, text)
        f.write_text(text.replace(old, new, 1))

    def add_film(self, attrs='controls preload="none" poster="film/poster.webp"', track=True):
        (self.site / "film").mkdir()
        for n in ("poster.webp", "a.mp4", "a.en.vtt"):
            (self.site / "film" / n).write_bytes(b"x")
        t = '<track kind="captions" src="film/a.en.vtt" srclang="en" default>' if track else ""
        self.edit("index.html", "</main>", f'<video {attrs}><source src="film/a.mp4" type="video/mp4">{t}</video></main>')

    def test_fixture_passes(self):
        code, out = run(self.site)
        self.assertEqual(code, 0, out)

    def test_install_steps_that_name_a_version_fail(self):
        (self.tmp / "README.md").write_text("tar -xzf keg-0.15.32-linux-x86_64.tar.gz")
        code, out = run(self.site)
        self.assertEqual(code, 1)
        self.assertIn("install_steps: README.md names keg-0.15.32-linux-x86_64", out)

    def test_live_site_passes_as_draft(self):
        code, out = run(SITE, "--draft")
        self.assertEqual(code, 0, out)

    def test_cloud_explains_what_is_billed_published_approved_and_reported(self):
        page = (SITE / "keg-cloud.html").read_text()
        for claim in ("US$16", "per month", "0.15.28", "public HTTPS by default",
                      "public: false", "account-runs", "auto", "person", "manual",
                      "refund", "cancellation", "contact@runkeg.com"):
            with self.subTest(claim=claim):
                self.assertIn(claim, page)
        for stale in ("nothing is for sale yet", "Nothing is public that", "Never told",
                      "holds each release until a person approves"):
            self.assertNotIn(stale, page + (SITE / "index.html").read_text())

    def test_pilot_explains_the_pause_private_access_and_data_exit(self):
        page = (SITE / "keg-cloud.html").read_text()
        for item in ("New sales and instance creation are paused", 'id="pilot-terms"',
                     "30 minutes", "refund", "cancel through", "request deletion",
                     "Acceptable use", "https://mcp.runkeg.com/privacy", "guaranteed uptime"):
            self.assertIn(item, page)

    def test_both_pages_show_how_to_report_abuse(self):
        # runkeg.dev lands on the homepage, and the Public Suffix List asks that
        # the suffix site show an abuse address or a link named "Report abuse".
        home = (SITE / "index.html").read_text()
        cloud = (SITE / "keg-cloud.html").read_text()
        self.assertIn('<a href="keg-cloud.html#report-abuse">Report abuse</a>', home)
        self.assertIn("abuse@runkeg.dev", home)
        self.assertIn('id="report-abuse"', cloud)
        self.assertIn('<a href="#report-abuse">Report abuse</a>', cloud)
        self.assertIn("abuse@runkeg.dev", cloud)

    def test_missing_version_line_fails(self):
        f = self.site / "index.html"
        lines = [l for l in f.read_text().splitlines() if "<p>Keg 0." not in l]
        f.write_text("\n".join(lines))
        code, out = run(self.site)
        self.assertEqual(code, 1)
        self.assertIn("FAIL version_lines: found 1, want 2", out)

    def test_missing_local_ref_fails(self):
        (self.site / "screenshots" / "containers.png").unlink()
        code, out = run(self.site)
        self.assertEqual(code, 1)
        self.assertIn("FAIL local_refs", out)
        self.assertIn("screenshots/containers.png", out)

    def test_good_film_passes(self):
        self.add_film()
        code, out = run(self.site)
        self.assertEqual(code, 0, out)

    def test_film_must_not_preload(self):
        self.add_film('controls preload="auto" poster="film/poster.webp"')
        code, out = run(self.site)
        self.assertIn("FAIL film: preload", out)

    def test_film_must_not_autoplay(self):
        self.add_film('controls autoplay preload="none" poster="film/poster.webp"')
        self.assertIn("FAIL film: autoplay", run(self.site)[1])

    def test_film_needs_captions(self):
        self.add_film(track=False)
        self.assertIn("FAIL film: captions", run(self.site)[1])

    def test_film_needs_poster(self):
        self.add_film('controls preload="none"')
        self.assertIn("FAIL film: poster", run(self.site)[1])

    def test_film_file_over_8mb_fails(self):
        self.add_film()
        (self.site / "film" / "a.mp4").write_bytes(b"x" * (8 * 1024 * 1024 + 1))
        self.assertIn("FAIL film: film/a.mp4 is over 8 MB", run(self.site)[1])

    def test_story_js_needs_reduced_motion_css(self):
        css = self.site / "site.css"
        css.write_text(css.read_text().replace("prefers-reduced-motion", "prefers-color-scheme"))
        (self.site / "story.js").write_text("")
        self.assertIn("FAIL reduced_motion", run(self.site)[1])
        (self.site / "site.css").write_text((self.site / "site.css").read_text() + "\n@media (prefers-reduced-motion: reduce) {}")
        self.assertEqual(run(self.site)[0], 0)

    def test_placeholder_fails_unless_draft(self):
        self.edit("index.html", "</main>", '<div data-placeholder="not from the run">x</div></main>')
        code, out = run(self.site)
        self.assertEqual(code, 1)
        self.assertIn("FAIL placeholders: 1 left (not from the run)", out)
        code, out = run(self.site, "--draft")
        self.assertEqual(code, 0, out)
        self.assertIn("placeholders: 1 left", out)


if __name__ == "__main__":
    unittest.main()
