#!/usr/bin/env python3
"""Reconstruct the ephemeral flow_coverage_check.py --task-plan consolidating JSON
for sprint-06, from the 13 task files' own committed REQUIREMENT-CONTRACT v1
blocks — the real artifact kb-sprint-tasks-plan builds in memory and never
commits.

GATE06-AMEND cycle 4 (R3): the PLANNING-COMMIT RULE.

A task's `supersedes` field means "I am knowingly overwriting a path that
already existed." The correct planning-time check is: was this path already
on disk at SPRINT.md's own `planned_from_source_sha` (the commit the sprint
was planned against)? Two cases:

  - ABSENT at planned_from_source_sha: the task created this path fresh.
    There was nothing to declare a collision with at planning time, so this
    reconstruction infers `supersedes` for it automatically (printed below,
    labelled "inferred") — this is the ONLY auto-inference this script does,
    and it never hides a real planning gap, because there was no gap: nothing
    existed yet to collide with.
  - PRESENT at planned_from_source_sha: the task modified a pre-existing
    file. THIS is exactly the collision `supersedes` exists to declare, and
    auto-inferring it would hide a genuine planning omission. This script
    NEVER infers these — they must be declared explicitly in the task's own
    REQUIREMENT-CONTRACT `supersedes` field, or the checker's
    SUPERSEDE_UNDECLARED finding fires, correctly.

Cycle 3's reconstruction called 17 SUPERSEDE_UNDECLARED findings uniformly
"noise from re-running after landing" — wrong for 7 of them, which really are
pre-existing files their owning tasks modified without declaring so. Cycle 4
fixes this classification and requires those 7 to be declared for real (see
GATE06-AMENDMENT.md's R3 section for the exact list and which tasks now
declare them).

Usage:
    python3 tools/reconstruct-task-plan.py <out.json>
    python3 ~/Projects/brain/tools/flow-coverage/flow_coverage_check.py \
        --task-plan <out.json> --human-flows human-flows.json \
        --project-root . --lane-root packages/web/e2e --json

Run from the repo root (the sprint's own tools/ dir resolves SPRINT_DIR and
REPO_ROOT relative to this file's own path).
"""
import json
import re
import subprocess
import sys
import os
import glob

HERE = os.path.dirname(os.path.abspath(__file__))
SPRINT_DIR = os.path.dirname(HERE)  # the sprint folder this tools/ dir sits in
SPRINT_ID = "sprint-06"  # matches this project's real packages/web/e2e/sprint-06/ lane convention
REPO_ROOT = os.path.abspath(os.path.join(SPRINT_DIR, "..", "..", "..", "..", ".."))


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
            # strips a SINGLE trailing parenthetical with no nested parens.
            raw = re.sub(r"\s*\([^()]*\)\s*$", "", raw).strip()
            paths.append(raw)
    return paths


def planned_from_source_sha(sprint_md_path):
    text = open(sprint_md_path, encoding="utf-8").read()
    m = re.search(r"^planned_from_source_sha:\s*([0-9a-f]+)\s*$", text, re.MULTILINE)
    if not m:
        raise ValueError(f"{sprint_md_path} has no planned_from_source_sha frontmatter field")
    return m.group(1)


def existed_at(sha, path, repo_root):
    """True if `path` was already tracked at commit `sha`."""
    result = subprocess.run(
        ["git", "-C", repo_root, "cat-file", "-e", f"{sha}:{path}"],
        capture_output=True,
    )
    return result.returncode == 0


def main():
    if len(sys.argv) != 2:
        print(f"usage: {sys.argv[0]} <out.json>", file=sys.stderr)
        return 2

    sha = planned_from_source_sha(os.path.join(SPRINT_DIR, "SPRINT.md"))
    print(f"planned_from_source_sha: {sha}", file=sys.stderr)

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
        declared_supersedes = set(contract.get("supersedes", []))

        # The planning-commit rule: auto-infer supersedes ONLY for paths
        # absent at planning time (nothing to have declared a collision
        # with). Paths present at planning time must be declared explicitly.
        supersedes = set(declared_supersedes)
        for path in write_allowed:
            if path in supersedes:
                continue
            if not existed_at(sha, path, REPO_ROOT):
                supersedes.add(path)
                print(f"  {task_id}: inferred supersedes (absent at {sha[:8]}): {path}", file=sys.stderr)

        reqs = contract.get("requirements", [])
        acs = [r for r in reqs if r.get("type") == "acceptance_criterion"]
        expanded_tasks.append({
            "task_id": task_id,
            "task_type": task_type,
            "acceptance_criteria": acs,
            "requirements": reqs,
            "guardrails": {"write_allowed": write_allowed},
            "supersedes": sorted(supersedes),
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
