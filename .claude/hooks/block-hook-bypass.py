#!/usr/bin/env python3
import json
import os
import re
import shlex
import sys

OPERATORS = {"&&", "||", ";", "|", "&", ";;", "(", ")", "\n"}
COMMIT_VALUE_SHORT = set("mFCcSt")
GIT_VALUE_OPTS = {
    "-c",
    "-C",
    "--git-dir",
    "--work-tree",
    "--namespace",
    "--exec-path",
    "--config-env",
}
CONFIG_READ_FLAGS = {
    "--get",
    "--get-all",
    "--get-regexp",
    "--list",
    "-l",
    "--unset",
    "--unset-all",
    "--show-origin",
}
ENV_ASSIGNMENT = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*=")
COMMAND_WRAPPERS = {"env", "command", "exec", "sudo", "nohup", "time"}
HOOK_FILE_WRITERS = re.compile(
    r"\b(rm|mv|cp|ln|chmod|truncate|tee|sed\s+-i|perl\s+-[a-z]*i)\b|>"
)

MESSAGE = (
    "Blocked: this would skip or disable the repo's pre-commit checks "
    "(secrets, personal data, no-new-comments). Fix what the hook reports "
    "instead. If you believe the hook is wrong, stop and tell the user."
)


def segments(command):
    try:
        lexer = shlex.shlex(command, posix=True, punctuation_chars=True)
        lexer.whitespace_split = True
        tokens = list(lexer)
    except ValueError:
        tokens = command.split()
    current = []
    for tok in tokens:
        if tok in OPERATORS or set(tok) <= set("&|;()"):
            if current:
                yield current
            current = []
        else:
            current.append(tok)
    if current:
        yield current


def commit_skips_hooks(args):
    for arg in args:
        if arg == "--":
            return False
        if arg == "--no-verify" or arg.startswith("--no-verify="):
            return True
        if arg.startswith("--"):
            continue
        if arg.startswith("-") and len(arg) > 1:
            for ch in arg[1:]:
                if ch == "n":
                    return True
                if ch in COMMIT_VALUE_SHORT:
                    break
    return False


def check_git(tokens):
    i = 1
    while i < len(tokens):
        tok = tokens[i]
        if tok in ("-c", "--config-env") and i + 1 < len(tokens):
            if "hookspath" in tokens[i + 1].lower():
                return True
            i += 2
            continue
        if "hookspath" in tok.lower():
            return True
        if tok in GIT_VALUE_OPTS:
            i += 2
            continue
        if tok.startswith("-"):
            i += 1
            continue
        break
    if i >= len(tokens):
        return False
    sub, args = tokens[i], tokens[i + 1 :]
    if sub == "commit":
        return commit_skips_hooks(args)
    if sub == "config":
        touches = any("hookspath" in a.lower() for a in args)
        return touches and not any(a in CONFIG_READ_FLAGS for a in args)
    return False


def bash_blocked(command):
    lowered = command.lower()
    if re.search(r"\bgit\b[^\n]*\bcommit\b[^\n]*--no-verify", command):
        return True
    if (
        "hookspath" in lowered
        and "git" in lowered
        and not re.search(r"config\s+(--get|--list|-l\b)", lowered)
    ):
        return True
    if ".git/hooks" in command and HOOK_FILE_WRITERS.search(command):
        return True
    for segment in segments(command):
        words = strip_prefixes(segment)
        if words and os.path.basename(words[0]) == "git" and check_git(words):
            return True
    return False


def strip_assignments(words):
    while words and ENV_ASSIGNMENT.match(words[0]):
        words = words[1:]
    return words


def strip_prefixes(words):
    words = strip_assignments(words)
    if words and words[0] in COMMAND_WRAPPERS:
        words = strip_assignments(words[1:])
    return words


def main():
    try:
        payload = json.load(sys.stdin)
    except ValueError:
        return 0
    tool = payload.get("tool_name", "")
    tool_input = payload.get("tool_input") or {}
    if tool == "Bash":
        blocked = bash_blocked(tool_input.get("command", ""))
    else:
        path = (tool_input.get("file_path") or "").replace(os.sep, "/")
        blocked = "/.git/hooks/" in path or path.startswith(".git/hooks/")
    if blocked:
        sys.stderr.write(MESSAGE + "\n")
        return 2
    return 0


if __name__ == "__main__":
    sys.exit(main())
