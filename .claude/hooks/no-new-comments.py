#!/usr/bin/env python3
import ast
import io
import json
import os
import re
import subprocess
import sys
import tokenize
from collections import Counter

C_LIKE = {
    ".js",
    ".jsx",
    ".mjs",
    ".cjs",
    ".ts",
    ".tsx",
    ".mts",
    ".cts",
    ".java",
    ".c",
    ".h",
    ".cc",
    ".cpp",
    ".hpp",
    ".go",
    ".rs",
    ".swift",
    ".kt",
    ".kts",
    ".cs",
    ".scala",
    ".dart",
    ".scss",
    ".less",
}
CSS = {".css"}
MARKUP = {".html", ".htm", ".vue", ".svelte", ".astro"}
PYTHON = {".py"}
HASH = {".sh", ".bash", ".zsh", ".rb", ".yml", ".yaml", ".toml", ".pl", ".r"}
EXCLUDED_DIRS = (".claude/", "node_modules/", "dist/", "build/", "vendor/", ".git/")

DIRECTIVE = re.compile(
    r"^\s*(!|eslint|global\s|@ts-|prettier-ignore|istanbul\s|c8\s|v8\s|@vite-ignore|webpack|biome-ignore|stylelint-|"
    r"jshint|@jsx|@license|@preserve|[#@]__PURE__|@flow|sourceMappingURL|sourceURL|/\s*<reference|noqa|"
    r"type:\s*ignore|pylint:|mypy:|pyright:|fmt:\s*(on|off|skip)|isort:|shellcheck|nolint|go:|\+build|"
    r"SPDX-License-Identifier|-\*-|coding[:=]|vim:|#?(end)?region\b|yaml-language-server)",
    re.IGNORECASE,
)

REGEX_PRECEDERS = set("(,=:[!&|?{};+-*%<>~^")
REGEX_KEYWORDS = {
    "return",
    "typeof",
    "instanceof",
    "in",
    "of",
    "new",
    "delete",
    "void",
    "throw",
    "case",
    "do",
    "else",
    "yield",
    "await",
}


def c_like_comments(src, line_comments=True, line_offset=0):
    out = []
    i, n, line = 0, len(src), 1 + line_offset
    stack = []
    last_sig = ""
    last_word = ""
    while i < n:
        ch = src[i]
        nxt = src[i + 1] if i + 1 < n else ""
        if stack and stack[-1] == "`":
            if ch == "\\":
                line += src[i : i + 2].count("\n")
                i += 2
                continue
            if ch == "`":
                stack.pop()
                i += 1
                last_sig, last_word = ")", ""
                continue
            if ch == "$" and nxt == "{":
                stack.append("{")
                i += 2
                last_sig, last_word = "{", ""
                continue
            if ch == "\n":
                line += 1
            i += 1
            continue
        if ch == "\n":
            line += 1
            i += 1
            continue
        if ch in " \t\r":
            i += 1
            continue
        if line_comments and ch == "/" and nxt == "/":
            end = src.find("\n", i)
            end = n if end == -1 else end
            out.append((line, src[i + 2 : end]))
            i = end
            continue
        if ch == "/" and nxt == "*":
            end = src.find("*/", i + 2)
            end = n if end == -1 else end
            body = src[i + 2 : end]
            out.append((line, body.lstrip("*")))
            line += body.count("\n")
            i = end + 2
            continue
        if ch in "'\"":
            j = i + 1
            while j < n and src[j] != ch and src[j] != "\n":
                j += 2 if src[j] == "\\" else 1
            line += src.count("\n", i, j)
            i = j + 1
            last_sig, last_word = ")", ""
            continue
        if ch == "`":
            stack.append("`")
            i += 1
            continue
        if (
            ch == "/"
            and line_comments
            and (
                last_sig == ""
                or last_sig in REGEX_PRECEDERS
                or last_word in REGEX_KEYWORDS
            )
        ):
            j, in_class = i + 1, False
            while j < n and src[j] != "\n":
                c = src[j]
                if c == "\\":
                    j += 2
                    continue
                if c == "[":
                    in_class = True
                elif c == "]":
                    in_class = False
                elif c == "/" and not in_class:
                    break
                j += 1
            i = j + 1
            last_sig, last_word = ")", ""
            continue
        if ch == "{":
            stack.append("{")
        elif ch == "}":
            if stack and stack[-1] == "{":
                stack.pop()
            if stack and stack[-1] == "`":
                i += 1
                continue
        if ch.isalnum() or ch in "_$":
            j = i
            while j < n and (src[j].isalnum() or src[j] in "_$"):
                j += 1
            last_word = src[i:j]
            last_sig = "a"
            i = j
            continue
        last_sig, last_word = ch, ""
        i += 1
    return out


def markup_comments(src):
    out = []
    for m in re.finditer(r"<!--(.*?)-->", src, re.S):
        out.append((src.count("\n", 0, m.start()) + 1, m.group(1)))
    for m in re.finditer(r"<(script|style)\b[^>]*>(.*?)</\1\s*>", src, re.S | re.I):
        offset = src.count("\n", 0, m.start(2))
        out.extend(
            c_like_comments(
                m.group(2),
                line_comments=m.group(1).lower() == "script",
                line_offset=offset,
            )
        )
    return out


def python_comments(src):
    out = []
    try:
        for tok in tokenize.generate_tokens(io.StringIO(src).readline):
            if tok.type == tokenize.COMMENT:
                out.append((tok.start[0], tok.string[1:]))
    except (tokenize.TokenError, IndentationError, SyntaxError):
        pass
    try:
        tree = ast.parse(src)
    except SyntaxError:
        return out
    for node in ast.walk(tree):
        if isinstance(
            node, (ast.Module, ast.ClassDef, ast.FunctionDef, ast.AsyncFunctionDef)
        ):
            body = getattr(node, "body", [])
            if body and isinstance(body[0], ast.Expr):
                value = body[0].value
                text = (
                    value.value
                    if isinstance(value, ast.Constant)
                    else getattr(value, "s", None)
                )
                if isinstance(text, str):
                    out.append((body[0].lineno, "docstring: " + text))
    return out


def hash_comments(src):
    out = []
    for lineno, raw in enumerate(src.splitlines(), 1):
        if lineno == 1 and raw.startswith("#!"):
            continue
        quote = None
        k = 0
        while k < len(raw):
            c = raw[k]
            if quote:
                if c == "\\" and quote == '"':
                    k += 2
                    continue
                if c == quote:
                    quote = None
            elif c in "'\"":
                quote = c
            elif c == "#" and (k == 0 or raw[k - 1] in " \t"):
                out.append((lineno, raw[k + 1 :]))
                break
            k += 1
    return out


def comments_for(path, src):
    ext = os.path.splitext(path)[1].lower()
    if ext in C_LIKE:
        return c_like_comments(src)
    if ext in CSS:
        return c_like_comments(src, line_comments=False)
    if ext in MARKUP:
        return markup_comments(src)
    if ext in PYTHON:
        return python_comments(src)
    if ext in HASH:
        return hash_comments(src)
    return None


def normalize(text):
    return " ".join(text.split())


def new_comments(path, old_src, new_src):
    new = comments_for(path, new_src)
    if new is None:
        return []
    old = Counter(normalize(t) for _, t in (comments_for(path, old_src or "") or []))
    found = []
    for lineno, text in new:
        key = normalize(text)
        if DIRECTIVE.match(text) or DIRECTIVE.match(key):
            continue
        if old[key] > 0:
            old[key] -= 1
            continue
        found.append((lineno, key))
    return found


def git(args, cwd):
    r = subprocess.run(
        ["git", *args],
        cwd=cwd,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        check=False,
    )
    return r.stdout.decode("utf-8", "replace") if r.returncode == 0 else None


def read_text(path):
    if not os.path.isfile(path):
        return None
    with open(path, encoding="utf-8", errors="replace") as f:
        return f.read()


def excluded(rel):
    rel = rel.replace(os.sep, "/")
    return any(rel.startswith(d) or ("/" + d) in rel for d in EXCLUDED_DIRS)


def report(results):
    lines = []
    for rel, hits in results:
        for lineno, text in hits:
            snippet = text if len(text) <= 90 else text[:87] + "..."
            lines.append(f"  {rel}:{lineno}  {snippet}")
    return "\n".join(lines)


RULE = (
    "No-comment rule: this repo does not allow new code comments or docstrings. "
    "Remove them and make the code say it instead (clear names, small functions, "
    "tests). Only tool directives are allowed (eslint-disable, @ts-expect-error, "
    "noqa, prettier-ignore, license headers, ...)."
)


def hook_mode():
    try:
        payload = json.load(sys.stdin)
    except ValueError:
        return 0
    tool_input = payload.get("tool_input") or {}
    tool_response = payload.get("tool_response") or {}
    path = (
        tool_input.get("file_path")
        or tool_input.get("notebook_path")
        or (tool_response.get("filePath") if isinstance(tool_response, dict) else None)
    )
    if not path or not os.path.isfile(path):
        return 0
    path = os.path.realpath(path)
    top = git(["rev-parse", "--show-toplevel"], os.path.dirname(path))
    if not top:
        return 0
    top = os.path.realpath(top.strip())
    rel = os.path.relpath(path, top)
    if excluded(rel):
        return 0
    new_src = read_text(path)
    old_src = git(["show", "HEAD:" + rel.replace(os.sep, "/")], top) or ""
    hits = new_comments(rel, old_src, new_src)
    if not hits:
        return 0
    sys.stderr.write(
        RULE + "\nNew comments in this edit:\n" + report([(rel, hits)]) + "\n"
    )
    return 2


def changed_files(cwd, spec):
    if spec == "staged":
        out = git(["diff", "--cached", "--name-only", "--diff-filter=ACMR"], cwd)
    elif spec == "worktree":
        tracked = git(["diff", "HEAD", "--name-only", "--diff-filter=ACMR"], cwd) or ""
        untracked = git(["ls-files", "--others", "--exclude-standard"], cwd) or ""
        out = tracked + "\n" + untracked
    else:
        out = git(["diff", "--name-only", "--diff-filter=ACMR", spec], cwd)
    return [p for p in (out or "").splitlines() if p.strip()]


def scan(cwd, spec):
    top = (git(["rev-parse", "--show-toplevel"], cwd) or "").strip()
    if not top:
        sys.stderr.write("no-new-comments: not in a git repository\n")
        return None
    if spec not in ("staged", "worktree"):
        base, _, head = spec.partition("..")
        head = head.lstrip(".") or "HEAD"
        base = (git(["merge-base", base, head], top) or base).strip()
    results = []
    for rel in changed_files(top, spec):
        if excluded(rel) or comments_for(rel, "") is None:
            continue
        if spec == "staged":
            old_src, new_src = (
                git(["show", "HEAD:" + rel], top),
                git(["show", ":" + rel], top),
            )
        elif spec == "worktree":
            old_src = git(["show", "HEAD:" + rel], top)
            new_src = read_text(os.path.join(top, rel))
        else:
            old_src, new_src = (
                git(["show", base + ":" + rel], top),
                git(["show", head + ":" + rel], top),
            )
        if new_src is None:
            continue
        hits = new_comments(rel, old_src or "", new_src)
        if hits:
            results.append((rel, hits))
    return results


def subagent_stop_mode():
    try:
        payload = json.load(sys.stdin)
    except ValueError:
        payload = {}
    results = scan(payload.get("cwd") or os.getcwd(), "worktree")
    if not results:
        return 0
    if payload.get("stop_hook_active"):
        sys.stderr.write(
            "no-new-comments: comments are still present; "
            "the commit check will block them.\n"
        )
        return 0
    sys.stderr.write(
        RULE
        + "\nUncommitted changes add these comments; remove them before finishing:\n"
        + report(results)
        + "\n"
    )
    return 2


def cli_mode(spec):
    results = scan(os.getcwd(), spec)
    if results is None:
        return 2
    if not results:
        print("no-new-comments: clean")
        return 0
    print(RULE + "\n" + report(results))
    return 1


def main(argv):
    if len(argv) > 1 and argv[1] == "--hook":
        return hook_mode()
    if len(argv) > 1 and argv[1] == "--subagent-stop":
        return subagent_stop_mode()
    if len(argv) > 1 and argv[1] in ("--staged", "--worktree"):
        return cli_mode(argv[1][2:])
    if len(argv) > 2 and argv[1] == "--range":
        return cli_mode(argv[2])
    sys.stderr.write(
        "usage: no-new-comments.py --hook | --subagent-stop | --staged | "
        "--worktree | --range BASE..HEAD\n"
    )
    return 2


if __name__ == "__main__":
    sys.exit(main(sys.argv))
