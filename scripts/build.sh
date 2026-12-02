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
cp site/index.html "$build_dir/index.html"

rm -rf dist
mv "$build_dir" dist
