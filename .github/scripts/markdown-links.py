#!/usr/bin/env python3
"""Check the relative links and anchors of every tracked Markdown file (VC-X-84 part 6; docs/development/ci-checks.md).

A link is broken when its file or folder does not exist, or when its anchor (`file.md#section`, `#section`) names no
heading or `<a id>`/`<a name>` of the target Markdown file. Anchors are derived as GitHub derives them: the heading's
text without Markdown formatting, lower case, every character that is not a letter, digit, space, hyphen or underscore
removed, spaces turned into hyphens, a repeated anchor numbered `-1`, `-2`, ... External links (http, https, mailto) are
not fetched: they would make the check depend on other sites. Code blocks and inline code are ignored.

Usage: markdown-links.py [FILE.md ...]   (default: every file of `git ls-files '*.md'`)
Exit code 1 with one line per broken link, 0 otherwise. Python standard library only.
"""

import os
import re
import subprocess
import sys
import unicodedata
from functools import lru_cache
from urllib.parse import unquote

FENCE = re.compile(r"^\s{0,3}(```|~~~)")
HEADING = re.compile(r"^\s{0,3}(#{1,6})\s+(.*?)\s*#*\s*$")
INLINE_CODE = re.compile(r"(`+)(.+?)\1")
# [text](target "title") and ![alt](target); the target ends at the first space or the closing parenthesis.
INLINE_LINK = re.compile(r"!?\[(?:[^\[\]]|\[[^\[\]]*\])*\]\(\s*<?([^)\s>]+)>?(?:\s+[\"'(][^)]*)?\)")
REFERENCE_DEF = re.compile(r"^\s{0,3}\[[^\]]+\]:\s*<?(\S+?)>?(?:\s+.*)?$")
HTML_ANCHOR = re.compile(r"<a\s+[^>]*?(?:id|name)\s*=\s*[\"']([^\"']+)[\"']", re.IGNORECASE)
EXTERNAL = re.compile(r"^(?:[a-z][a-z0-9+.-]*:|//)", re.IGNORECASE)


def content_lines(path):
    """Yield (line number, text) outside fenced code blocks, inline code removed."""
    in_fence = None
    with open(path, encoding="utf-8") as f:
        for number, line in enumerate(f, 1):
            fence = FENCE.match(line)
            if fence:
                if in_fence is None:
                    in_fence = fence.group(1)
                elif fence.group(1) == in_fence:
                    in_fence = None
                continue
            if in_fence is None:
                yield number, INLINE_CODE.sub("", line.rstrip("\n"))


def plain_heading(text):
    text = re.sub(r"`+([^`]*)`+", r"\1", text)  # code spans keep their text
    text = re.sub(r"!?\[([^\]]*)\]\([^)]*\)", r"\1", text)  # links keep their text
    text = re.sub(r"<[^>]+>", "", text)  # inline HTML
    text = re.sub(r"(\*\*|__|\*|_|~~)(?=\S)(.+?)(?<=\S)\1", r"\2", text)  # emphasis
    return text


def slug(text):
    kept = []
    for ch in plain_heading(text).strip().lower():
        category = unicodedata.category(ch)
        if ch in (" ", "-", "_") or category[0] in ("L", "N") or category == "Mn":
            kept.append(ch)
    return "".join(kept).replace(" ", "-")


@lru_cache(maxsize=None)
def anchors(path):
    found, seen = set(), {}
    in_fence = None
    with open(path, encoding="utf-8") as f:
        for line in f:
            fence = FENCE.match(line)
            if fence:
                if in_fence is None:
                    in_fence = fence.group(1)
                elif fence.group(1) == in_fence:
                    in_fence = None
                continue
            if in_fence is not None:
                continue
            heading = HEADING.match(line)
            if heading:
                base = slug(heading.group(2))
                count = seen.get(base, 0)
                seen[base] = count + 1
                found.add(base if count == 0 else f"{base}-{count}")
            found.update(a.lower() for a in HTML_ANCHOR.findall(line))
    return found


def check(path):
    broken = []
    base_dir = os.path.dirname(path)
    for number, line in content_lines(path):
        targets = INLINE_LINK.findall(line)
        reference = REFERENCE_DEF.match(line)
        if reference:
            targets.append(reference.group(1))
        for target in targets:
            if EXTERNAL.match(target):
                continue
            file_part, _, fragment = target.partition("#")
            file_part = unquote(file_part.split("?", 1)[0])
            resolved = os.path.normpath(os.path.join(base_dir, file_part)) if file_part else path
            if file_part and not os.path.exists(resolved):
                broken.append(f"{path}:{number}: {target}: no such file or folder")
                continue
            if fragment and resolved.endswith(".md") and os.path.isfile(resolved):
                if unquote(fragment).lower() not in anchors(resolved):
                    broken.append(f"{path}:{number}: {target}: no heading or anchor '{fragment}' in {resolved}")
    return broken


def main(argv):
    files = argv or subprocess.run(["git", "ls-files", "-z", "*.md"], check=True, capture_output=True, text=True).stdout.split("\0")
    files = [f for f in files if f]
    broken = [problem for f in files for problem in check(f)]
    for problem in broken:
        print(problem)
    print(f"{len(files)} Markdown file(s) checked, {len(broken)} broken link(s)", file=sys.stderr)
    return 1 if broken else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
