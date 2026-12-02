#!/bin/sh
set -eu

cd "$(dirname "$0")/.."
build_dir=$(mktemp -d .dist.XXXXXXXX)
trap 'rm -rf "$build_dir"' EXIT

# Keep JupyterLite's task database with this build's temporary files.
source_dir=$(pwd)
mkdir "$build_dir/.build"
(
    cd "$build_dir/.build"
    jupyter lite build --lite-dir "$source_dir" --output-dir "$PWD/../notebook"
    jupyter lite check --lite-dir "$source_dir" --output-dir "$PWD/../notebook"
)
rm -rf "$build_dir/.build"
test -f "$build_dir/notebook/tree/index.html"
test -f "$build_dir/notebook/files/practice.ipynb"
test -f "$build_dir/notebook/files/practice.csv"
test -f "$build_dir/notebook/files/check_setup.ipynb"
cp site/index.html site/exam-mode.json site/exam-mode.css site/exam-mode.js site/analytics.js \
    site/local-backup.css site/local-backup.js site/pc-file.js site/workspace.js \
    site/file-trash.css site/file-trash.js "$build_dir/"

python3 - "$build_dir" <<'EXAM_ASSETS'
from hashlib import sha256
from pathlib import Path
import sys

root = Path(sys.argv[1])
css_hash = sha256((root / "exam-mode.css").read_bytes()).hexdigest()[:12]
js_hash = sha256((root / "exam-mode.js").read_bytes()).hexdigest()[:12]
analytics_hash = sha256((root / "analytics.js").read_bytes()).hexdigest()[:12]
workspace_hash = sha256((root / "workspace.js").read_bytes()).hexdigest()[:12]
for filename, prefix in (
    ("index.html", "./"),
    ("notebook/tree/index.html", "../../"),
    ("notebook/notebooks/index.html", "../../"),
):
    page = root / filename
    markup = page.read_text()
    assert markup.count("</head>") == 1, filename
    analytics_path = "/notebook/" + filename.removesuffix("index.html")
    assets = (
        f'<link rel="stylesheet" href="{prefix}exam-mode.css?v={css_hash}">\n'
        f'<script defer src="{prefix}exam-mode.js?v={js_hash}"></script>\n'
        f'<script defer src="{prefix}analytics.js?v={analytics_hash}" data-page="{analytics_path}"></script>\n'
    )
    if filename != "index.html":
        assets += f'<script defer src="{prefix}workspace.js?v={workspace_hash}"></script>\n'
        trash_css = sha256((root / "file-trash.css").read_bytes()).hexdigest()[:12]
        trash_js = sha256((root / "file-trash.js").read_bytes()).hexdigest()[:12]
        assets += f'<link rel="stylesheet" href="{prefix}file-trash.css?v={trash_css}">\n'
        assets += f'<script defer src="{prefix}file-trash.js?v={trash_js}"></script>\n'
    if filename == "notebook/notebooks/index.html":
        for asset, template in (
            ("local-backup.css", '<link rel="stylesheet" href="{url}">'),
            ("local-backup.js", '<script defer src="{url}"></script>'),
        ):
            version = sha256((root / asset).read_bytes()).hexdigest()[:12]
            assets += template.format(url=f"{prefix}{asset}?v={version}") + "\n"
    elif filename == "notebook/tree/index.html":
        version = sha256((root / "pc-file.js").read_bytes()).hexdigest()[:12]
        assets += f'<script defer src="{prefix}pc-file.js?v={version}"></script>\n'
    page.write_text(markup.replace("</head>", assets + "</head>"))
EXAM_ASSETS

if [ "${GITHUB_REPOSITORY:-}" = "takwon-sungshin/sfda-notebook" ]; then
    for page in index.html 404.html notebook/index.html notebook/tree/index.html notebook/notebooks/index.html; do
        cp site/moved.html "$build_dir/$page"
    done
fi

rm -rf dist
mv "$build_dir" dist
