#!/usr/bin/env bash
# Publish versioned docs/wiki pages to each repository's native GitHub Wiki.
# Usage: bash scripts/publish-stevora-wikis.sh [--enable-wikis] [--dry-run]
set -Eeuo pipefail

ORG=stefan1318
ENABLE=0
DRY_RUN=0
for arg in "$@"; do
  case "$arg" in
    --enable-wikis) ENABLE=1 ;;
    --dry-run) DRY_RUN=1 ;;
    -h|--help) echo "Usage: $0 [--enable-wikis] [--dry-run]"; exit 0 ;;
    *) echo "Unknown argument: $arg" >&2; exit 2 ;;
  esac
done

for tool in gh git python3; do
  command -v "$tool" >/dev/null || { echo "Missing tool: $tool" >&2; exit 1; }
done
gh auth status >/dev/null
gh auth setup-git >/dev/null
git config user.name >/dev/null || { echo "Configure git user.name" >&2; exit 1; }
git config user.email >/dev/null || { echo "Configure git user.email" >&2; exit 1; }
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT
failed=0
published=0
skipped=0

for name in stevora-home-assistant-apps Ha_android stevora-ios-private HA_iOS stevora-memory-sync; do
  echo "=== $ORG/$name ==="
  wiki_flag="$(gh api "repos/$ORG/$name" --jq .has_wiki)" || { failed=$((failed+1)); continue; }
  if [ "$wiki_flag" != true ]; then
    if [ "$ENABLE" -eq 1 ] && [ "$DRY_RUN" -eq 0 ]; then
      if ! gh api --method PATCH "repos/$ORG/$name" -F has_wiki=true >/dev/null; then
        echo "Cannot enable Wiki. Check Settings > General > Features > Wikis."
        failed=$((failed+1))
        continue
      fi
    else
      echo "Wiki disabled; run with --enable-wikis."
      skipped=$((skipped+1))
      continue
    fi
  fi
  source_dir="$WORK/$name-source"
  wiki_dir="$WORK/$name-wiki"
  if ! gh repo clone "$ORG/$name" "$source_dir" -- --branch main --depth 1; then
    failed=$((failed+1)); continue
  fi
  if [ ! -f "$source_dir/docs/wiki/Home.md" ]; then
    echo "Missing docs/wiki/Home.md."
    failed=$((failed+1)); continue
  fi
  if ! git clone --quiet "https://github.com/$ORG/$name.wiki.git" "$wiki_dir"; then
    echo "Initialize the Wiki Home page in the GitHub UI, then rerun."
    echo "https://github.com/$ORG/$name/wiki"
    failed=$((failed+1)); continue
  fi

  # Preserve unrelated pages. Fix in-repo relative links for the Wiki context.
  python3 - "$source_dir/docs/wiki" "$wiki_dir" "$ORG" "$name" <<'PY'
import pathlib, posixpath, re, sys
source, target = pathlib.Path(sys.argv[1]), pathlib.Path(sys.argv[2])
owner, repo = sys.argv[3:5]
for item in sorted(source.glob("*.md")):
    body = item.read_text(encoding="utf-8")
    def fix(match):
        url = match.group(1)
        if "://" in url or url.startswith(("#", "mailto:")):
            return "](" + url + ")"
        path, sep, frag = url.partition("#")
        if path.startswith(("../", "./")):
            resolved = posixpath.normpath(posixpath.join("docs/wiki", path))
            return "](https://github.com/{}/{}/blob/main/{}{})".format(
                owner, repo, resolved, ("#" + frag if sep else "")
            )
        if path.endswith(".md") and "/" not in path:
            return "](" + path[:-3] + ("#" + frag if sep else "") + ")"
        return "](" + url + ")"
    body = re.sub(r"\]\(([^)]*)\)", fix, body)
    (target / item.name).write_text(body, encoding="utf-8")
PY

  git -C "$wiki_dir" add -- '*.md'
  if git -C "$wiki_dir" diff --cached --quiet; then
    echo "Already up to date."
    continue
  fi
  if [ "$DRY_RUN" -eq 1 ]; then
    git -C "$wiki_dir" diff --cached --stat
    continue
  fi
  if git -C "$wiki_dir" commit -m "docs: sync STEVORA Wiki from main documentation" &&
     git -C "$wiki_dir" push origin HEAD; then
    published=$((published+1))
    echo "Published: https://github.com/$ORG/$name/wiki"
  else
    echo "Failed to commit/push Wiki. Check credentials and GitHub permissions."
    failed=$((failed+1))
  fi
done
echo "Wiki sync: published=$published skipped=$skipped failed=$failed"
if [ "$failed" -ne 0 ] || [ "$skipped" -ne 0 ]; then exit 1; fi
