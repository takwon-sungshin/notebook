#!/bin/sh
set -eu

cd "$(dirname "$0")/.."
build_dir=$(mktemp -d .dist.XXXXXXXX)
trap 'rm -rf "$build_dir"' EXIT

jupyter lite build --output-dir "$build_dir/notebook"
jupyter lite check --output-dir "$build_dir/notebook"
test -f "$build_dir/notebook/tree/index.html"
test -f "$build_dir/notebook/files/practice.ipynb"
test -f "$build_dir/notebook/files/practice.csv"
test -f "$build_dir/notebook/files/check_setup.ipynb"
cp site/index.html site/exam-mode.json site/exam-mode.css site/exam-mode.js site/analytics.js "$build_dir/"

python3 - "$build_dir" <<'EXAM_ASSETS'
from hashlib import sha256
from pathlib import Path
import sys

root = Path(sys.argv[1])
css_hash = sha256((root / "exam-mode.css").read_bytes()).hexdigest()[:12]
js_hash = sha256((root / "exam-mode.js").read_bytes()).hexdigest()[:12]
analytics_hash = sha256((root / "analytics.js").read_bytes()).hexdigest()[:12]
for filename, prefix in (
    ("index.html", "./"),
    ("notebook/tree/index.html", "../../"),
    ("notebook/notebooks/index.html", "../../"),
):
    page = root / filename
    markup = page.read_text()
    assert markup.count("</head>") == 1, filename
    analytics_path = "/sfda-notebook/" + filename.removesuffix("index.html")
    assets = (
        f'<link rel="stylesheet" href="{prefix}exam-mode.css?v={css_hash}">\n'
        f'<script defer src="{prefix}exam-mode.js?v={js_hash}"></script>\n'
        f'<script defer src="{prefix}analytics.js?v={analytics_hash}" data-page="{analytics_path}"></script>\n'
    )
    page.write_text(markup.replace("</head>", assets + "</head>"))
EXAM_ASSETS

rm -rf dist
mv "$build_dir" dist
