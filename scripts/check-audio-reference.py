# SPDX-License-Identifier: Apache-2.0
"""Optional independent reproduction using a caller-supplied Demolab 2.0.1."""
import hashlib
import json
from pathlib import Path
import subprocess
import sys
import tempfile

fixtures = Path(__file__).resolve().parents[1] / "tests/fixtures/audio-bridge"
cli = Path(sys.argv[1]).resolve(strict=True)


def run(*args):
    response = subprocess.check_output([cli, *args])
    return json.loads(response)["result"]


def compare(path):
    if path.read_bytes() != (fixtures / path.name).read_bytes():
        raise ValueError(f"fixture mismatch in {path.name}")


with tempfile.TemporaryDirectory() as tmp:
    root = Path(tmp)
    bank = root / "switch.dmlb"
    info = run("pack", fixtures / "bank.json", "--out", bank)
    compare(bank)
    for asset in info["assets"]:
        name = asset["id"]
        single = root / "single.json"
        single.write_text(json.dumps({
            "format": "demolab.events.v1", "bank_sha256": info["bank_sha256"],
            "frames": asset["frames"],
            "events": [{"frame": 0, "command": {"op": "play", "slot": 0, "asset": name}}],
        }), encoding="utf-8")
        clip = root / f"{name}.wav"
        run("replay", bank, single, "--out", clip)
        if hashlib.sha256(clip.read_bytes()).hexdigest() != asset["wav_sha256"]:
            raise ValueError(f"clip drift in {name}")
        compare(clip)

    # Also accept a log saved by the lab, including explicit play defaults.
    log = sys.argv[2] if len(sys.argv) > 2 else fixtures / "events.json"
    for block in (1, 128, 317, 4096):
        report = run("replay", bank, log, "--block", str(block))
        if report != json.loads((fixtures / "reference.json").read_text(encoding="utf-8")):
            raise ValueError(f"replay drift with block {block}")
    print(json.dumps(report, sort_keys=True))
