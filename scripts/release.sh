#!/usr/bin/env bash
# Cut a release: bump version, tag, push. GitHub Actions builds and publishes.
#
#   npm run release              # patch bump (0.1.0 -> 0.1.1)
#   npm run release -- minor
#   npm run release -- major
#   npm run release -- 0.2.0     # exact version
#   npm run release -- current   # tag whatever is already in the files (first publish)
set -euo pipefail

root="$(cd "$(dirname "$0")/.." && pwd)"
cd "$root"

bump="${1:-patch}"

if ! git rev-parse --is-inside-work-tree >/dev/null 2>&1; then
  echo "Not a git repository." >&2
  exit 1
fi

if [[ -n "$(git status --porcelain)" ]]; then
  echo "Working tree is dirty. Commit or stash first." >&2
  git status -sb >&2
  exit 1
fi

branch="$(git branch --show-current)"
if [[ "$branch" != "main" && "$branch" != "master" ]]; then
  echo "Release from main or master (currently on '${branch}')." >&2
  exit 1
fi

if [[ -z "$(git remote get-url origin 2>/dev/null || true)" ]]; then
  echo "No git remote named origin." >&2
  exit 1
fi

version="$(node "$root/scripts/bump-version.mjs" "$bump")"
tag="v${version}"

if git rev-parse "$tag" >/dev/null 2>&1; then
  echo "Tag ${tag} already exists." >&2
  exit 1
fi

if [[ -n "$(git status --porcelain)" ]]; then
  git add package.json package-lock.json src-tauri/Cargo.toml src-tauri/Cargo.lock src-tauri/tauri.conf.json
  git commit -m "Release ${tag}"
fi

git tag -a "$tag" -m "TailRemote Desktop ${tag}"
git push origin HEAD
git push origin "$tag"

remote="$(git remote get-url origin)"
repo="$(printf '%s\n' "$remote" | sed -E 's#^git@github.com:##; s#^https://github.com/##; s#\.git$##')"

echo
echo "Pushed ${tag}."
echo "Actions: https://github.com/${repo}/actions"
echo "Release: https://github.com/${repo}/releases/tag/${tag}"
