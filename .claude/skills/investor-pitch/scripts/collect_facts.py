#!/usr/bin/env python3
"""Collect the measurable facts of Vermieter Cockpit DE from a checkout of the repository.

    python3 collect_facts.py <repo-path> [--ref upstream/main] [--out facts.json]

Reads files only through `git show <ref>:<path>` and `git ls-tree`, so the working tree and the checked-out branch do not
matter. Every number in the pitch comes from here; nothing is estimated.
"""
import argparse, json, re, subprocess, sys
from datetime import datetime, timezone


def git(repo, *args):
    return subprocess.run(["git", "-C", repo, *args], check=True, capture_output=True, text=True).stdout


def files(repo, ref, prefix=""):
    out = git(repo, "ls-tree", "-r", "--name-only", ref, *([prefix] if prefix else []))
    return [f for f in out.splitlines() if f]


def show(repo, ref, path):
    try:
        return git(repo, "show", f"{ref}:{path}")
    except subprocess.CalledProcessError:
        return ""


def lines(repo, ref, paths):
    return sum(show(repo, ref, p).count("\n") for p in paths)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("repo")
    ap.add_argument("--ref", default="upstream/main")
    ap.add_argument("--out")
    a = ap.parse_args()
    repo, ref = a.repo, a.ref
    try:
        git(repo, "rev-parse", "--verify", ref)
    except subprocess.CalledProcessError:
        sys.exit(f"unknown ref {ref} in {repo}: run 'git fetch upstream' first, or pass --ref")

    sha = git(repo, "rev-parse", "--short", ref).strip()
    date = git(repo, "log", "-1", "--format=%cs", ref).strip()
    all_files = files(repo, ref)

    is_test = re.compile(r"\.(test|e2e\.test|test-support)\.(ts|tsx)$")
    backend_src = [f for f in all_files if f.startswith("services/de-backend/src/") and re.search(r"\.ts$", f) and not is_test.search(f)]
    cockpit_src = [f for f in all_files if f.startswith("webapps/cockpit/src/") and re.search(r"\.(ts|tsx)$", f) and not is_test.search(f)]
    test_files = [f for f in all_files if re.search(r"\.test\.(ts|tsx)$", f)]
    acceptance = [f for f in all_files if re.search(r"phase-\d+-acceptance\.e2e\.test\.ts$", f)]
    migrations = [f for f in all_files if re.match(r"services/de-backend/src/infrastructure/postgres/migrations/\d{4}_.*\.ts$", f) and not is_test.search(f)]
    docs_md = [f for f in all_files if f.startswith("docs/") and f.endswith(".md")]

    inventory = show(repo, ref, "docs/development/api-inventory.md")
    m = re.search(r"Routes:\s*(\d+)", inventory)
    routes = int(m.group(1)) if m else None

    status = show(repo, ref, "docs/STATUS.md")
    m = re.search(r"Phases 0[–-](\d+) are implemented", status)
    phases = int(m.group(1)) if m else None
    m = re.search(r"\*\*As of:\*\*\s*([0-9-]+)", status)
    status_date = m.group(1) if m else None

    backlog = show(repo, ref, "docs/development/backlog.md")
    rows = [r for r in backlog.splitlines() if re.match(r"\|\s*VC-", r)]
    done = sum(1 for r in rows if re.search(r"\|\s*\**done", r, re.I))
    planned = sum(1 for r in rows if re.search(r"\|\s*\**planned", r, re.I))

    tags = [t for t in git(repo, "tag", "--merged", ref, "--sort=-v:refname").splitlines() if t]

    facts = {
        "source": {"ref": ref, "commit": sha, "commit_date": date, "status_as_of": status_date,
                    "collected_at": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")},
        "phases_implemented_up_to": phases,
        "routes": routes,
        "migrations": len(migrations),
        "test_files": len(test_files),
        "acceptance_tests": len(acceptance),
        "backend_files": len(backend_src),
        "backend_lines": lines(repo, ref, backend_src),
        "cockpit_files": len(cockpit_src),
        "cockpit_lines": lines(repo, ref, cockpit_src),
        "docs_files": len(docs_md),
        "backlog_items": len(rows),
        "backlog_done": done,
        "backlog_planned": planned,
        "latest_release_tag": tags[0] if tags else None,
        "afa_recording_ships_off": "ships off" in status,
    }
    text = json.dumps(facts, indent=2, ensure_ascii=False)
    if a.out:
        open(a.out, "w").write(text + "\n")
    print(text)


if __name__ == "__main__":
    main()
