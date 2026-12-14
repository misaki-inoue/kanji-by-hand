#!/usr/bin/env bash
# Scan changes for secrets, credential files and personal info before they reach GitHub.
#
#   leak-scan.sh                 # scan staged changes (run before every commit)
#   leak-scan.sh <base>..<head>  # scan a commit range (run before every push), e.g. origin/main..HEAD
#
# Prints file:line and the rule that matched, never the matched text itself, so secrets
# don't end up in logs or transcripts. Exit 0 = clean, 1 = blocking finding, 2 = usage error.
set -u

range="${1:-}"
if [ -n "$range" ]; then
  diff_args=("$range")
else
  diff_args=(--cached)
fi

git rev-parse --git-dir >/dev/null 2>&1 || { echo "leak-scan: not in a git repository" >&2; exit 2; }

files=$(git diff --name-only --diff-filter=ACMR "${diff_args[@]}") || exit 2
if [ -z "$files" ]; then
  echo "leak-scan: nothing to scan"
  exit 0
fi

# Added lines as "file:line:text". -U0 means every "+" line is new content.
added=$(git diff -U0 --no-color --no-ext-diff --diff-filter=ACMR "${diff_args[@]}" | awk '
  /^\+\+\+ / { file = substr($0, 7); next }
  /^@@/      { match($0, /\+[0-9]+/); line = substr($0, RSTART + 1, RLENGTH - 1) - 1; next }
  /^\+/      { line++; print file ":" line ":" substr($0, 2); next }
')

block=0
warn=0

report() { # severity rule matches...
  local sev="$1" rule="$2" hits="$3"
  [ -z "$hits" ] && return
  while IFS= read -r h; do
    printf '%-5s %-28s %s\n' "$sev" "$rule" "$h"
  done <<<"$hits"
  if [ "$sev" = "BLOCK" ]; then block=1; else warn=1; fi
}

# 1. Files that should almost never be committed.
risky=$(printf '%s\n' "$files" \
  | grep -Ei '(^|/)(\.env(\.[^/]*)?|[^/]*\.(pem|key|p12|pfx|jks|keystore)|id_(rsa|dsa|ecdsa|ed25519)|credentials[^/]*\.json|service[-_]?account[^/]*\.json|\.npmrc|\.pypirc|\.netrc|settings\.local\.json|[^/]*\.tfstate)$' \
  | grep -Evi '\.env\.(example|sample|template|defaults)$' || true)
report BLOCK "credential-like file" "$risky"

# 2. Known secret formats and generic "secret = <literal>" assignments.
scan() { # severity rule regex [extra grep flag, e.g. -i]
  local hits
  hits=$(printf '%s\n' "$added" | grep -E ${4:-} -- "$3" | cut -d: -f1,2 || true)
  report "$1" "$2" "$hits"
}
scan BLOCK "private key block"     '-----BEGIN ([A-Z]+ )?PRIVATE KEY-----'
scan BLOCK "AWS access key"        'A(KIA|SIA)[0-9A-Z]{16}'
scan BLOCK "GitHub token"          '(gh[pousr]_[A-Za-z0-9]{36,}|github_pat_[A-Za-z0-9_]{40,})'
scan BLOCK "Anthropic/OpenAI key"  'sk-(ant-|proj-)?[A-Za-z0-9_-]{20,}'
scan BLOCK "Slack token"           'xox[abposr]-[A-Za-z0-9-]{10,}'
scan BLOCK "Google API key"        'AIza[0-9A-Za-z_-]{35}'
scan BLOCK "Stripe live key"       '(sk|rk)_live_[0-9A-Za-z]{16,}'
scan BLOCK "JWT"                   'eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}'
scan BLOCK "URL with password"     '[a-z][a-z0-9+.-]*://[^/:@[:space:]]+:[^/@[:space:]]{3,}@'
scan WARN  "secret-like assignment" '(api[_-]?key|secret|token|passw(or)?d|client[_-]?secret|auth)["'"'"']?[[:space:]]*[:=][[:space:]]*["'"'"'][^"'"'"'[:space:]]{8,}["'"'"']' -i

# 3. Personal info about whoever is running this.
email=$(git config user.email || true)
if [ -n "$email" ] && [ "${email%%@users.noreply.github.com}" = "$email" ]; then
  hits=$(printf '%s\n' "$added" | grep -F -- "$email" | cut -d: -f1,2 || true)
  report BLOCK "your git email" "$hits"
fi
if [ -n "${HOME:-}" ] && [ "$HOME" != "/" ]; then
  hits=$(printf '%s\n' "$added" | grep -F -- "$HOME" | cut -d: -f1,2 || true)
  report BLOCK "your home directory path" "$hits"
fi
scan WARN  "email address"         '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}'

# 4. Large files (often data dumps, builds or binaries committed by accident).
while IFS= read -r f; do
  [ -f "$f" ] || continue
  size=$(wc -c <"$f" | tr -d ' ')
  if [ "$size" -gt 1048576 ]; then report WARN "file over 1 MB" "$f"; fi
done <<<"$files"

if command -v gitleaks >/dev/null 2>&1; then
  echo "leak-scan: gitleaks is installed; also run it for broader coverage (see SKILL.md)."
fi

if [ "$block" -eq 1 ]; then
  echo "leak-scan: BLOCKED. Remove or replace the flagged content before committing/pushing."
  exit 1
fi
if [ "$warn" -eq 1 ]; then
  echo "leak-scan: passed with warnings. Look at each WARN line and confirm it is safe to publish."
  exit 0
fi
echo "leak-scan: clean"
exit 0
