"""Build SafeToAsk for every major browser from the extension/ folder.

Outputs:
  dist/safetoask-<version>-chromium.zip   Chrome, Edge, Brave, Opera, Arc, Vivaldi
  dist/safetoask-<version>-firefox.zip    Firefox
  docs/downloads/safetoask-chromium.zip   latest Chromium build, linked from the website
  docs/downloads/safetoask-firefox.zip    latest Firefox build, linked from the website

Run: python3 build.py
"""
import json, shutil, zipfile
from pathlib import Path

ROOT = Path(__file__).parent
SRC = ROOT / "extension"
DIST = ROOT / "dist"
SITE_DOWNLOADS = ROOT / "docs" / "downloads"
FILES = ["manifest.json", "patterns.js", "content.js", "content.css", "popup.html", "popup.js", "icons"]

FIREFOX = {
    "gecko": {
        "id": "extension@safetoask.app",
        # data_collection_permissions needs Firefox 142 or later (desktop and Android).
        "strict_min_version": "142.0",
        # Required for new Firefox extensions: this one collects and sends nothing.
        "data_collection_permissions": {"required": ["none"]},
    }
}


def build(target, patch):
    out = DIST / target
    shutil.rmtree(out, ignore_errors=True)
    out.mkdir(parents=True)
    for f in FILES:
        src = SRC / f
        (shutil.copytree if src.is_dir() else shutil.copy2)(src, out / f)
    m = json.loads((SRC / "manifest.json").read_text())
    patch(m)
    (out / "manifest.json").write_text(json.dumps(m, indent=2))
    zpath = DIST / f"safetoask-{m['version']}-{target}.zip"
    with zipfile.ZipFile(zpath, "w", zipfile.ZIP_DEFLATED) as z:
        for p in sorted(out.rglob("*")):
            if p.is_file():
                z.write(p, p.relative_to(out))
    SITE_DOWNLOADS.mkdir(parents=True, exist_ok=True)
    shutil.copy2(zpath, SITE_DOWNLOADS / f"safetoask-{target}.zip")
    return zpath


if __name__ == "__main__":
    print(build("chromium", lambda m: None))
    print(build("firefox", lambda m: m.update(browser_specific_settings=FIREFOX)))
