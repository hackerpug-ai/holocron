#!/usr/bin/env python3
"""Prove SPEC-REPAIR-FUL-FIX-021-AC-2 repaired the on-disk FUL-FIX-021 contract."""
from __future__ import annotations

import json
import re
import subprocess
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[2]
TARGET = (
    REPO
    / ".spec/prds/fulcrum/tasks/sprint-01-produce-one-trustworthy-candidate-dossier-on-self-owned-inference"
    / "FUL-FIX-021-arbitrate-the-8003-model-dir-bind-so-the-provisioned-fulcrum-substrate-survives-a-normal-fleet-start.md"
)
VALIDATOR = Path("/Users/justinrich/Projects/brain/tools/validate-scenario/validate_scenario.py")
HOLO = "packages/platform/src/cli/holo.ts"


def fail(msg: str) -> None:
    print(f"ASSERT_FAIL: {msg}", file=sys.stderr)
    sys.exit(1)


def main() -> int:
    text = TARGET.read_text(encoding="utf-8")
    end = "-->"
    marker = "<!-- REQUIREMENT-CONTRACT v1 " + end
    matches = re.findall(
        re.escape(marker) + r"\s*<!--\s*(\{.*?\})\s*" + re.escape(end),
        text,
        re.S,
    )
    if text.count(end) != 2:
        fail(f"expected exactly 2 HTML terminators, got {text.count(end)}")
    if len(matches) != 1:
        fail(f"expected 1 REQUIREMENT-CONTRACT JSON block, got {len(matches)}")
    contract = json.loads(matches[0])
    if contract.get("task_id") != "FUL-FIX-021":
        fail(f"task_id {contract.get('task_id')!r} != FUL-FIX-021")

    try:
        write_allowed = text.split("**WRITE-ALLOWED**", 1)[1].split("**WRITE-PROHIBITED**", 1)[0]
    except IndexError:
        fail("WRITE-ALLOWED / WRITE-PROHIBITED sections missing")
    if not write_allowed.strip():
        fail("empty WRITE-ALLOWED list")
    if HOLO not in write_allowed:
        fail(f"{HOLO} omitted from WRITE-ALLOWED")
    if write_allowed.count(HOLO) < 1:
        fail("holo.ts count (0)")

    fixtures = contract.get("fixtures") or {}
    if "live_split_brain_fleet" in fixtures:
        fail("AC-2 fixture still named live_split_brain_fleet")
    if "live_equal_bind_fleet" not in fixtures:
        fail("live_equal_bind_fleet fixture missing")

    ac2 = next((r for r in contract["requirements"] if r.get("id") == "AC-2"), None)
    if ac2 is None:
        fail("AC-2 missing from FUL-FIX-021")
    case = ac2["scenario"]["cases"][0]
    if case.get("start_ref") != "live_equal_bind_fleet":
        fail(f"AC-2 start_ref is {case.get('start_ref')!r}")
    observe = case["end_state"]["must_observe"]
    observe_blob = " ".join(observe)
    if "served_ids=5" in observe_blob or "drift=2" in observe_blob:
        fail("AC-2 must_observe still requires served_ids=5 or drift=2")
    if "served_ids=3" not in observe_blob or "drift=0" not in observe_blob:
        fail("AC-2 must_observe missing unconditional equal-bind served_ids=3 drift=0")
    if "exit=0" not in observe_blob:
        fail("AC-2 must_observe missing unconditional exit=0")
    ac2_blob = json.dumps(ac2)
    if "holo fleet:bind-check --json" not in ac2_blob:
        fail("AC-2 no longer requires holo fleet:bind-check --json")
    if ":8003/v1/models" not in ac2_blob:
        fail("AC-2 no longer probes real :8003/v1/models")
    if "if (extra" in ac2_blob or "expectedExit" in json.dumps(case["end_state"]):
        fail("AC-2 oracles still encode extra-count conditionals")

    ids = [r.get("id") for r in contract["requirements"]]
    if ids != ["AC-1", "AC-2", "AC-3", "AC-4"]:
        fail(f"requirement ids drifted: {ids}")

    proc = subprocess.run(
        [sys.executable, str(VALIDATOR)],
        input=json.dumps(contract),
        capture_output=True,
        text=True,
        check=False,
    )
    sys.stdout.write(proc.stdout)
    sys.stderr.write(proc.stderr)
    if proc.returncode != 0:
        fail(f"validate_scenario.py exited {proc.returncode}")
    try:
        result = json.loads(proc.stdout)
    except json.JSONDecodeError as err:
        fail(f"validate_scenario.py stdout is not JSON: {err}")
    if result.get("ok") is not True:
        fail(f"validate_scenario.py ok is {result.get('ok')!r}")
    print(
        json.dumps(
            {
                "repair": "SPEC-REPAIR-FUL-FIX-021-AC-2",
                "holo_ts_write_allowed": True,
                "ac2_start_ref": case.get("start_ref"),
                "ac2_must_observe": observe,
                "validate_scenario_ok": True,
                "validate_scenario_exit": 0,
                "scenario_count": result.get("scenario_count"),
            },
            indent=2,
        )
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
