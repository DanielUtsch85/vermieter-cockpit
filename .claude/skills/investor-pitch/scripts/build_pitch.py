#!/usr/bin/env python3
"""Build, version and log the investor pitch of Vermieter Cockpit DE.

    python3 .claude/skills/investor-pitch/scripts/build_pitch.py --repo . --out ../vermieter-cockpit-pitch \
        [--ref upstream/main] [--major] [--force] [--note "..."]

The output folder must lie OUTSIDE the repository: investor material is never committed.

The output folder keeps everything between runs:
    pitch-inputs.yaml, pitch-content.yaml   editable copies (created from the skill's defaults on the first run)
    state.json                              last version, the hashes it was built from, its facts
    CHANGELOG.md                            one entry per version: what changed and why
    versions/<name>-vX.Y-<date>.pdf         every version, never overwritten
    versions/<name>-vX.Y-<date>.facts.json  the facts each version was built from
    <name>-aktuell.pdf                      copy of the newest version

A new version is made only when the facts, the content or the inputs changed (or with --force).
MINOR goes up by default; MAJOR only with --major (a new narrative, a new ask, a decided business model).
"""
import argparse, hashlib, json, shutil, subprocess, sys, tempfile
from datetime import datetime, timezone
from pathlib import Path

try:
    import yaml
    from jinja2 import Environment, FileSystemLoader, StrictUndefined
except ImportError:
    sys.exit("missing Python packages: pip install jinja2 pyyaml playwright && python3 -m playwright install chromium")

SKILL = Path(__file__).resolve().parent.parent
NAME = "Vermieter-Cockpit-Investoren-Pitch"
EXPECTED_PAGES = 10


def digest(obj):
    return hashlib.sha256(json.dumps(obj, sort_keys=True, ensure_ascii=False).encode()).hexdigest()[:16]


def collect(repo, ref):
    out = subprocess.run([sys.executable, str(SKILL / "scripts/collect_facts.py"), repo, "--ref", ref],
                         check=True, capture_output=True, text=True).stdout
    return json.loads(out)


def stable(facts):
    f = json.loads(json.dumps(facts)); f["source"].pop("collected_at", None); return f


def render_strings(obj, env, f):
    if isinstance(obj, str):
        return env.from_string(obj).render(f=f) if "{{" in obj else obj
    if isinstance(obj, list):
        return [render_strings(x, env, f) for x in obj]
    if isinstance(obj, dict):
        return {k: render_strings(v, env, f) for k, v in obj.items()}
    return obj


def to_pdf(html_path, pdf_path):
    try:
        from playwright.sync_api import sync_playwright
        with sync_playwright() as p:
            try:
                browser = p.chromium.launch()
            except Exception:
                browser = p.chromium.launch(channel="chrome")
            page = browser.new_page()
            page.goto(html_path.as_uri(), wait_until="networkidle")
            page.evaluate("document.fonts.ready")
            page.pdf(path=str(pdf_path), prefer_css_page_size=True, print_background=True)
            browser.close()
            return
    except ImportError:
        pass
    for chrome in ("google-chrome", "chromium", "chromium-browser",
                   "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"):
        if shutil.which(chrome) or Path(chrome).exists():
            subprocess.run([chrome, "--headless=new", "--disable-gpu", "--no-pdf-header-footer",
                            f"--print-to-pdf={pdf_path}", html_path.as_uri()], check=True, capture_output=True)
            return
    sys.exit("no browser for the PDF: pip install playwright && python3 -m playwright install chromium")


def page_count(pdf):
    try:
        from pypdf import PdfReader
        return len(PdfReader(str(pdf)).pages)
    except ImportError:
        return None


def diff_facts(old, new, prefix=""):
    changes = []
    for k in sorted(set(old) | set(new)):
        a, b = old.get(k), new.get(k)
        if isinstance(a, dict) and isinstance(b, dict):
            changes += diff_facts(a, b, f"{prefix}{k}.")
        elif a != b:
            changes.append(f"{prefix}{k}: {a} → {b}")
    return changes


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--repo", required=True)
    ap.add_argument("--ref", default="upstream/main")
    ap.add_argument("--out", required=True)
    ap.add_argument("--major", action="store_true")
    ap.add_argument("--force", action="store_true")
    ap.add_argument("--note", default="", help="one sentence for the changelog: why this version")
    a = ap.parse_args()

    repo = Path(a.repo).expanduser().resolve()
    out = Path(a.out).expanduser().resolve()
    if out == repo or repo in out.parents:
        sys.exit(f"the output folder {out} lies inside the repository; choose one outside it, e.g. {repo.parent / 'vermieter-cockpit-pitch'}")
    (out / "versions").mkdir(parents=True, exist_ok=True)
    for name in ("pitch-inputs.yaml", "pitch-content.yaml"):
        if not (out / name).exists():
            shutil.copy(SKILL / name, out / name)
            print(f"created {out / name} from the skill's default")

    ref = a.ref
    if subprocess.run(["git", "-C", str(repo), "rev-parse", "--verify", "-q", ref], capture_output=True).returncode != 0 \
            and ref == "upstream/main":
        ref = "origin/main"  # a clone of the original repository has no "upstream"
        print("no upstream/main here; measuring origin/main")
    facts = collect(str(repo), ref)
    content = yaml.safe_load((out / "pitch-content.yaml").read_text())
    inputs = yaml.safe_load((out / "pitch-inputs.yaml").read_text())
    hashes = {"facts": digest(stable(facts)), "content": digest(content), "inputs": digest(inputs),
              "template": digest((SKILL / "templates/pitch.html.j2").read_text())}
    fonts = repo / "site" / "fonts"
    if not fonts.is_dir():
        sys.exit(f"fonts not found in {fonts}; the pitch uses the project site's self-hosted fonts")

    state_file = out / "state.json"
    state = json.loads(state_file.read_text()) if state_file.exists() else {}
    changed = [k for k, v in hashes.items() if state.get("hashes", {}).get(k) != v]
    if state and not changed and not a.force:
        print(f"unchanged: v{state['version']} is current ({state['pdf']})")
        return

    major, minor = (int(x) for x in state.get("version", "0.0").split("."))
    if not state:
        major, minor = 1, 0
    elif a.major:
        major, minor = major + 1, 0
    else:
        minor += 1
    version = f"{major}.{minor}"
    date = datetime.now(timezone.utc).strftime("%Y-%m-%d")

    env = Environment(loader=FileSystemLoader(str(SKILL / "templates")), undefined=StrictUndefined, autoescape=True)
    c = render_strings(content, env, facts)
    freigegeben = bool(inputs.get("freigabe", {}).get("freigegeben_von"))
    html = env.get_template("pitch.html.j2").render(
        c=c, i=inputs, f=facts, version=version, datum=date, freigegeben=freigegeben,
        elevator=c["elevator_pitch"], fonts=fonts.as_uri())
    if "{{" in html or "{%" in html:
        sys.exit("unrendered template code in the HTML; nothing written")

    stem = f"{NAME}-v{version}-{date}"
    pdf = out / "versions" / f"{stem}.pdf"
    with tempfile.TemporaryDirectory() as tmp:
        h = Path(tmp) / "pitch.html"; h.write_text(html)
        to_pdf(h, pdf)
    n = page_count(pdf)
    if n is not None and n != EXPECTED_PAGES:
        print(f"WARNING: {n} pages instead of {EXPECTED_PAGES}: a slide overflows; shorten its text and build again (--force)")
    (out / "versions" / f"{stem}.facts.json").write_text(json.dumps(facts, indent=2, ensure_ascii=False) + "\n")
    shutil.copy(pdf, out / f"{NAME}-aktuell.pdf")

    lines = [f"## v{version} ({date})", "", f"- Code: {facts['source']['ref']} {facts['source']['commit']} ({facts['source']['commit_date']})"]
    lines.append(f"- Freigabe: {'freigegeben von ' + inputs['freigabe']['freigegeben_von'] + ', ' + str(inputs['freigabe'].get('freigegeben_am','')) if freigegeben else 'Entwurf, nicht freigegeben'}")
    if a.note:
        lines.append(f"- Anlass: {a.note}")
    if state:
        fd = diff_facts(stable(state.get("facts", {"source": {}})), stable(facts))
        if fd:
            lines.append("- Geänderte Fakten:")
            lines += [f"  - {x}" for x in fd]
        for k, label in (("content", "Inhalt (pitch-content.yaml)"), ("inputs", "Angaben (pitch-inputs.yaml)"), ("template", "Layout")):
            if k in changed:
                lines.append(f"- {label} geändert")
    else:
        lines.append("- Erste Version")
    log = out / "CHANGELOG.md"
    old = log.read_text() if log.exists() else "# Investoren-Pitch: Versionen\n\n"
    head, _, rest = old.partition("\n\n")
    log.write_text(head + "\n\n" + "\n".join(lines) + "\n\n" + rest)

    state = {"version": version, "date": date, "pdf": str(pdf.relative_to(out)), "pages": n, "hashes": hashes, "facts": facts}
    state_file.write_text(json.dumps(state, indent=2, ensure_ascii=False) + "\n")
    print(f"built v{version}: {pdf} ({n} pages)")


if __name__ == "__main__":
    main()
