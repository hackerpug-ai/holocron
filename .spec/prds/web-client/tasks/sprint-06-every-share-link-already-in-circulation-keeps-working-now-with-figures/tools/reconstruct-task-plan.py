#!/usr/bin/env python3
"""Reconstruct the ephemeral flow_coverage_check.py --task-plan consolidating JSON
for sprint-06, from the 13 task files' own committed REQUIREMENT-CONTRACT v1
blocks — the real artifact kb-sprint-tasks-plan builds in memory and never
commits.

GATE06-AMEND cycle 3 (R3): this reconstruction reads `supersedes` and
`task_type` STRICTLY from each task's own declared contract fields — it does
NOT auto-infer supersedes from file-existence (cycle 2's reconstruction did,
which is why its "ok: true, zero findings" claim did not reproduce: FIX-GATE06-3
and FIX-GATE06-4's own MODIFY paths were never declared in their contracts).

Usage:
    python3 tools/reconstruct-task-plan.py <out.json>
    python3 ~/Projects/brain/tools/flow-coverage/flow_coverage_check.py \
        --task-plan <out.json> --human-flows human-flows.json \
        --project-root . --lane-root packages/web/e2e --json

Run from the sprint's task-plan repo root (the `.spec/prds/.../tasks/` sprint
folder is `SPRINT_DIR` below, resolved relative to the repo root this script's
own path implies four levels up: tools/ -> sprint dir -> tasks -> web-client
-> prds -> .spec -> repo root).
"""
import json
import re
import sys
import os
import glob

HERE = os.path.dirname(os.path.abspath(__file__))
SPRINT_DIR = os.path.dirname(HERE)  # the sprint folder this tools/ dir sits in
SPRINT_ID = "sprint-06"  # matches this project's real packages/web/e2e/sprint-06/ lane convention


def extract_contract(text):
    m = re.search(r"<!-- REQUIREMENT-CONTRACT v1 -->\s*<!--\n(.*?)\n-->", text, re.DOTALL)
    if not m:
        return None
    return json.loads(m.group(1))


def extract_task_type(text):
    m = re.search(r"\*\*Type:\*\*\s*(\w+)", text)
    return m.group(1) if m else None


def extract_write_allowed(text):
    m = re.search(r"\*\*WRITE-ALLOWED:\*\*\s*\n\n(.*?)\n\n\*\*WRITE-PROHIBITED", text, re.DOTALL)
    if not m:
        return []
    paths = []
    for line in m.group(1).splitlines():
        bm = re.search(r"`([^`]+)`", line)
        if bm:
            raw = bm.group(1)
            # Strip a trailing "(NEW ...)" / "(MODIFY ...)" annotation. Only
            # strips a SINGLE trailing parenthetical with no nested parens —
            # a bullet whose annotation contains its own parens must keep the
            # annotation prose free of "(" / ")" (see FIX-GATE06-3/4's own
            # bullets, rewritten in cycle 2 after this exact parser choked on
            # nested parens once).
            raw = re.sub(r"\s*\([^()]*\)\s*$", "", raw).strip()
            paths.append(raw)
    return paths


def main():
    if len(sys.argv) != 2:
        print(f"usage: {sys.argv[0]} <out.json>", file=sys.stderr)
        return 2

    expanded_tasks = []
    journey_proofs = []
    files = sorted(glob.glob(os.path.join(SPRINT_DIR, "*.md")))
    for f in files:
        base = os.path.basename(f)
        if base in ("SPRINT.md", "GATE-RESULTS.md", "GATE06-AMENDMENT.md"):
            continue
        text = open(f, encoding="utf-8").read()
        contract = extract_contract(text)
        if not contract:
            continue
        task_id = contract.get("task_id")
        task_type = extract_task_type(text)
        write_allowed = extract_write_allowed(text)
        supersedes = contract.get("supersedes", [])
        reqs = contract.get("requirements", [])
        acs = [r for r in reqs if r.get("type") == "acceptance_criterion"]
        expanded_tasks.append({
            "task_id": task_id,
            "task_type": task_type,
            "acceptance_criteria": acs,
            "requirements": reqs,
            "guardrails": {"write_allowed": write_allowed},
            "supersedes": supersedes,
        })
        # The journey proof is READ06-003's own AC-1 (scenario.id ==
        # "journeys/j-cold-forward"), carrying flow_ref: null in its own
        # acceptance_criterion record — task_plan_check's journey_proofs is a
        # SEPARATE top-level array kb-sprint-tasks-plan assembles from exactly
        # this AC's fields at consolidation time; it is not stored per-task.
        for ac in acs:
            scenario = ac.get("scenario") or {}
            if scenario.get("id") == "journeys/j-cold-forward":
                journey_proofs.append({
                    "flow_ref": "journeys/j-cold-forward",
                    "phase": "post-integration",
                    "owner_task_id": task_id,
                    "test_file": ac.get("test_file"),
                    "test_function": ac.get("test_function"),
                    "verify": ac.get("verify"),
                    "test_tier": ac.get("test_tier"),
                    "verification_service": ac.get("verification_service"),
                    "surface_policy": ac.get("surface_policy"),
                })

    plan = {
        "sprint_id": SPRINT_ID,
        "expanded_tasks": expanded_tasks,
        "journey_proofs": journey_proofs,
        "blocked_flows": [],
    }
    with open(sys.argv[1], "w") as fh:
        json.dump(plan, fh, indent=2)
    print(f"wrote {len(expanded_tasks)} tasks, {len(journey_proofs)} journey_proofs to {sys.argv[1]}")
    for t in expanded_tasks:
        print(" ", t["task_id"], t["task_type"], len(t["acceptance_criteria"]), "ACs",
              "supersedes=" + str(t["supersedes"]) if t["supersedes"] else "")
    return 0


if __name__ == "__main__":
    sys.exit(main())
