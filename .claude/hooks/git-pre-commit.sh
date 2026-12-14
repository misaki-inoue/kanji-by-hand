#!/usr/bin/env bash
# Pre-commit checks for this repo. Installed by .git/hooks/pre-commit, which execs this file.
# Blocks the commit if any check fails or if a required tool is missing (fail closed).
#
#   1. gitleaks       - broad secret detection (~150 rules), staged changes only
#   2. git-secrets    - AWS keys and any patterns registered with `git secrets --add`
#   3. leak-scan.sh   - credential files, your git email, your home folder path
#   4. no-new-comments.py - house rule: no new code comments or docstrings
#
# Bypassing with `git commit --no-verify` is denied for Claude in .claude/settings.json.
#
# Setup on a new clone (git hooks are not versioned):
#   1. Install gitleaks: download gitleaks_<ver>_darwin_x64.tar.gz from github.com/gitleaks/gitleaks/releases,
#      check it against the release's checksums.txt, put the binary in /usr/local/bin.
#   2. git secrets --install && git secrets --register-aws
#   3. Replace .git/hooks/pre-commit with a wrapper that runs: exec bash .claude/hooks/git-pre-commit.sh "$@"
#      (keep the commit-msg and prepare-commit-msg hooks git-secrets installed).
set -u

root=$(git rev-parse --show-toplevel)
main_root=$(cd "$(git rev-parse --git-common-dir)/.." && pwd)
failed=()

find_file() {
  local base
  for base in "$root" "$main_root"; do
    if [ -f "$base/$1" ]; then
      printf '%s\n' "$base/$1"
      return 0
    fi
  done
  return 1
}

check() {
  local name="$1"
  shift
  if ! "$@"; then
    failed+=("$name")
  fi
}

if git diff --cached --quiet; then
  exit 0
fi

if command -v gitleaks >/dev/null 2>&1; then
  check gitleaks gitleaks git --pre-commit --staged --redact --no-banner --log-level warn "$root"
else
  echo "pre-commit: gitleaks is not installed (expected in /usr/local/bin)." >&2
  failed+=("gitleaks (missing)")
fi

if command -v git-secrets >/dev/null 2>&1; then
  check git-secrets git secrets --pre_commit_hook -- "$@"
else
  echo "pre-commit: git-secrets is not installed." >&2
  failed+=("git-secrets (missing)")
fi

if leak_scan=$(find_file .claude/skills/ship-feature/scripts/leak-scan.sh); then
  check leak-scan bash "$leak_scan"
else
  failed+=("leak-scan (missing)")
fi

if no_comments=$(find_file .claude/hooks/no-new-comments.py); then
  check no-new-comments python3 "$no_comments" --staged
else
  failed+=("no-new-comments (missing)")
fi

if [ "${#failed[@]}" -gt 0 ]; then
  echo "" >&2
  echo "pre-commit: commit blocked by: ${failed[*]}" >&2
  echo "Fix the findings above and commit again. If a finding is a false positive, tell the repo owner;" >&2
  echo "don't bypass the hook." >&2
  exit 1
fi
exit 0
