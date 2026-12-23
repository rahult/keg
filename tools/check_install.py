"""Percent of the public Linux install steps that find a file in the latest release.

Usage: python3 tools/check_install.py

Runs each page's own lines, up to the one that works out the archive's name,
for both processors, and looks for that name in the latest release's manifest.
It downloads the manifest and no archive. The last line printed is the number.
"""
import html, json, pathlib, re, subprocess, urllib.request

ROOT = pathlib.Path(__file__).resolve().parent.parent
PAGES = ("README.md", "docs/GETTING-STARTED.md", "site/docs/index.html")
MANIFEST = "https://github.com/rahult/keg/releases/latest/download/manifest.json"


def archive(text, arch):
    """The archive name the steps in this page arrive at, or None."""
    fixed = re.search(r"^(?:<pre[^>]*><code>)?tar -xzf (keg-[\d.]+-linux-)\w+(\.tar\.gz)", text, re.M)
    if fixed:
        return fixed[1] + arch + fixed[2]
    steps = re.search(r"^(?:<pre[^>]*><code>)?(base=\S+\nfile=.+)$", text, re.M)
    if not steps:
        return None
    script = f"uname() {{ echo {arch}; }}\n{html.unescape(steps[1])}\necho $file"
    return subprocess.run(["sh", "-c", script], capture_output=True, text=True, timeout=30).stdout.strip()


def main():
    with urllib.request.urlopen(MANIFEST, timeout=20) as reply:
        files = {a["file"] for a in json.load(reply)["assets"].values()}
    tried = [(page, arch, archive((ROOT / page).read_text(), arch)) for page in PAGES for arch in ("x86_64", "aarch64")]
    for page, arch, name in tried:
        print(f"{'ok  ' if name in files else 'FAIL'} {page} on {arch}: {name or 'no steps found'}")
    print(round(100 * sum(name in files for _, _, name in tried) / len(tried)))


if __name__ == "__main__":
    main()
