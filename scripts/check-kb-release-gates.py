#!/usr/bin/env python3
"""Keep the dispatch gate identical to the approved Identity reference."""

from hashlib import sha256
import json
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parents[1]
# SHA-256 of the gate block in hackerpug-ai/home-one's release-identity.yml
# Git blob 3449cec8e6c6dec0ca41695e43e6473978836760, including its trailing lines.
REFERENCE = "7b837713c2796e7ef75777b8ebccb97d32779670629e75e7f18feabdc961c5ca"
services = json.loads((ROOT / ".spec/services.json").read_text())["services"]

for service in services:
    name = service["name"]
    workflow = ROOT / service["workflow"]
    content = workflow.read_bytes()
    gate = re.search(rb"^  gate:\n.*?(?=^  [\w-]+:\n)", content, re.M | re.S)
    if gate is None or sha256(gate[0].replace(name.encode(), b"identity")).hexdigest() != REFERENCE:
        raise SystemExit(f"{workflow.name} gate differs from the approved Identity reference")
    for job in re.split(rb"^  [\w-]+:\n", content[gate.end():], flags=re.M)[1:]:
        if not re.search(rb"^    needs: (?:gate|\[gate, [\w-]+\])$", job, re.M):
            raise SystemExit(f"{workflow.name} has a job that does not wait for the gate")
        if b"    if: github.run_attempt == 1\n" not in job:
            raise SystemExit(f"{workflow.name} has a job that can run on a retry")
        if b"      ref: ${{ needs.gate.outputs.sha || 'gate-refused' }}\n" not in job:
            raise SystemExit(f"{workflow.name} has a job that does not use the verified SHA")
    print(f"{workflow.name}: reference gate and release jobs match")
