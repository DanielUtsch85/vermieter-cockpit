#!/usr/bin/env python3
"""Check the project site in site/ (VC-X-85; docs/development/projektseite.md). Python standard library only.

Checks, in this order:
  1. facts: every element with data-fact="<name>" in site/index.html shows the value the repository has today:
       routes            the "Routes: N." line of docs/development/api-inventory.md
       migrations        the entries of services/de-backend/src/infrastructure/postgres/migrations/index.ts
       test-files        tracked files ending in .test.ts, .test.tsx, .spec.ts or .spec.tsx
       acceptance-tests  tracked files ending in acceptance.e2e.test.ts
     `--write` writes the current values into site/index.html instead of failing.
  2. no external resources: no <script>, <link>, <img>, <source>, <iframe> or CSS url()/@import that loads from
     another server (a visitor's IP must reach no third party; links a visitor clicks, <a href>, are allowed).
  3. local links: every relative href/src in site/*.html and url() in site/*.css points to an existing file, and every
     #anchor on the same page to an existing id.
  4. with --release only: no "[BITTE AUSFÜLLEN" placeholder is left (Impressum, Datenschutz). The publishing job runs it;
     pull requests do not, so the templates can be merged before they are filled.

Usage: site-check.py [--write] [--release]     exit 1 with one line per problem, 0 otherwise.
"""

import os
import re
import subprocess
import sys

SITE = "site"
INDEX = os.path.join(SITE, "index.html")
PLACEHOLDER = "[BITTE AUSFÜLLEN"


def git_files():
    out = subprocess.run(["git", "ls-files", "-z"], check=True, capture_output=True, text=True).stdout
    return [f for f in out.split("\0") if f]


def current_facts():
    with open("docs/development/api-inventory.md", encoding="utf-8") as f:
        routes = re.search(r"^Routes: (\d+)\.$", f.read(), re.M)
    with open("services/de-backend/src/infrastructure/postgres/migrations/index.ts", encoding="utf-8") as f:
        migrations = len(re.findall(r"^\s*'\d{4}_[a-z0-9_]+': m\d{4},$", f.read(), re.M))
    files = git_files()
    return {
        "routes": int(routes.group(1)) if routes else None,
        "migrations": migrations,
        "test-files": sum(1 for f in files if re.search(r"\.(test|spec)\.tsx?$", f)),
        "acceptance-tests": sum(1 for f in files if f.endswith("acceptance.e2e.test.ts")),
    }


FACT = re.compile(r'(<(\w+)[^>]*\bdata-fact="([a-z-]+)"[^>]*>)([^<]*)(</\2>)')


def check_facts(write):
    with open(INDEX, encoding="utf-8") as f:
        html = f.read()
    facts = current_facts()
    problems, seen = [], set()

    def fix(m):
        name, shown = m.group(3), m.group(4).strip()
        seen.add(name)
        if name not in facts:
            problems.append(f"{INDEX}: data-fact=\"{name}\" is not a known fact ({', '.join(facts)})")
            return m.group(0)
        value = facts[name]
        if value is None:
            problems.append(f"{INDEX}: fact {name} could not be read from the repository")
            return m.group(0)
        if shown != str(value):
            if write:
                return f"{m.group(1)}{value}{m.group(5)}"
            problems.append(f"{INDEX}: data-fact=\"{name}\" shows {shown}, the repository has {value} "
                            f"(run: python3 .github/scripts/site-check.py --write)")
        return m.group(0)

    updated = FACT.sub(fix, html)
    for name in facts:
        if name not in seen:
            problems.append(f"{INDEX}: no element with data-fact=\"{name}\"")
    if write and updated != html:
        with open(INDEX, "w", encoding="utf-8") as f:
            f.write(updated)
        print(f"{INDEX}: facts updated")
    return problems


EXTERNAL_TAG = re.compile(r"<(script|link|img|source|iframe|embed|object|video|audio)\b[^>]*?\b(?:src|href|srcset|data)\s*=\s*[\"']\s*(?:https?:)?//", re.I)
EXTERNAL_CSS = re.compile(r"(?:url\(\s*[\"']?\s*(?:https?:)?//|@import)", re.I)
REF = re.compile(r"\b(?:href|src)\s*=\s*[\"']([^\"']+)[\"']", re.I)
CSS_URL = re.compile(r"url\(\s*[\"']?([^\"')]+)[\"']?\s*\)", re.I)
IDS = re.compile(r"\bid\s*=\s*[\"']([^\"']+)[\"']", re.I)


def site_files(ext):
    return sorted(os.path.join(root, n) for root, _, names in os.walk(SITE) for n in names if n.endswith(ext))


def check_resources_and_links(release):
    problems = []
    for path in site_files(".html") + site_files(".css"):
        with open(path, encoding="utf-8") as f:
            text = f.read()
        base = os.path.dirname(path)
        for number, line in enumerate(text.split("\n"), 1):
            if EXTERNAL_TAG.search(line) or (path.endswith(".css") or "<style" in text) and EXTERNAL_CSS.search(line):
                problems.append(f"{path}:{number}: loads a resource from another server")
            if release and PLACEHOLDER in line:
                problems.append(f"{path}:{number}: placeholder left: {line.strip()[:80]}")
        refs = REF.findall(text) if path.endswith(".html") else CSS_URL.findall(text)
        ids = set(IDS.findall(text))
        for ref in refs:
            if re.match(r"^(?:[a-z][a-z0-9+.-]*:|//)", ref, re.I):
                continue
            target, _, anchor = ref.partition("#")
            if target:
                resolved = os.path.normpath(os.path.join(base, target))
                if not os.path.exists(resolved):
                    problems.append(f"{path}: {ref}: no such file")
            elif anchor and anchor not in ids:
                problems.append(f"{path}: #{anchor}: no element with this id")
    return problems


def main(argv):
    write, release = "--write" in argv, "--release" in argv
    unknown = [a for a in argv if a not in ("--write", "--release")]
    if unknown:
        print(__doc__)
        return 2
    problems = check_facts(write) + check_resources_and_links(release)
    for p in problems:
        print(p)
    print(f"site check: {len(problems)} problem(s){' (release)' if release else ''}", file=sys.stderr)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))
