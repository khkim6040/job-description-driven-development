#!/usr/bin/env bash
# Fails while any experiment has no result yet, or has a result but an empty Retro.
# Run it before starting a new posting or experiment (see AGENTS.md, "The lock").
set -euo pipefail
cd "$(dirname "$0")/.."

# Prints how many lines of real text stand under headings that start with "## $2".
# Sub-headings and HTML comments do not count as text.
filled() {
  awk -v want="$2" '
    /^```/ { fence = !fence }
    !fence && /^## / {
      title = substr($0, 4); sub(/[ \t]*<!--.*-->[ \t]*$/, "", title)
      inside = (index(title, want) == 1); next
    }
    inside {
      line = $0; gsub(/<!--.*-->/, "", line)
      if (line ~ /^#+ /) next
      if (line ~ /[^ \t]/) n++
    }
    END { print n + 0 }
  ' "$1"
}

status=0
found=0
while IFS= read -r file; do
  found=1
  if [ "$(filled "$file" Result)" -eq 0 ]; then
    echo "OPEN    $file (no result yet)"; status=1
  elif [ "$(filled "$file" Retro)" -eq 0 ]; then
    echo "LOCKED  $file (Retro is empty)"; status=1
  else
    echo "done    $file"
  fi
done < <(find . -name node_modules -prune -o -path '*/experiments/[0-9][0-9]-*.md' -print | sort)

[ "$found" -eq 1 ] || echo "no experiments yet"
[ "$status" -eq 0 ] || echo "Finish Gate 3 (or the open experiment) before starting a new one."
exit "$status"
