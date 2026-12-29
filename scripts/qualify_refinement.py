# SPDX-License-Identifier: Apache-2.0
"""Rebuild trusted HEAD, check local dist and stage three separate offline archives.

No network, dispatch, tagging, signing, publication or evidence admission.
"""
import argparse
import hashlib
import json
from pathlib import Path
import shutil
import stat
import subprocess
import sys
import tarfile
import tempfile
import zipfile

ROOT = Path(__file__).resolve().parents[1]


def run(cwd, *args, data=None):
    return subprocess.run(args, cwd=cwd, input=data, capture_output=True, check=True,
                          timeout=120).stdout


def require(value, message):
    if not value:
        raise ValueError(message)


def sha(data):
    return hashlib.sha256(data).hexdigest()


def compare_tree(reference, candidate):
    """Walk only directories from the trusted build. Never execute the candidate."""
    require(stat.S_ISDIR(candidate.lstat().st_mode), f"directory required: {candidate}")
    children = {p.name: p for p in reference.iterdir()}
    require(children.keys() == {p.name for p in candidate.iterdir()},
            f"membership mismatch: {candidate}")
    for name, source in children.items():
        target = candidate / name
        if stat.S_ISDIR(source.lstat().st_mode):
            compare_tree(source, target)
        else:
            info = target.lstat()
            require(stat.S_ISREG(source.lstat().st_mode) and stat.S_ISREG(info.st_mode)
                    and info.st_size == source.stat().st_size
                    and target.read_bytes() == source.read_bytes(), f"file mismatch: {target}")


def archive(source, target):
    """Fixed order, permissions and DOS epoch. Store verbatim, independent of zlib."""
    files = {}
    for path in sorted(source.rglob("*")):
        mode = path.lstat().st_mode
        if stat.S_ISDIR(mode):
            continue
        require(stat.S_ISREG(mode), f"regular file required: {path}")
        files[path.relative_to(source).as_posix()] = path
    require({"manifest.json", "LICENSE", "NOTICE"} <= files.keys(), "missing distribution metadata")
    with zipfile.ZipFile(target, "x") as output:
        for name, path in files.items():
            entry = zipfile.ZipInfo(name)
            entry.create_system = 3
            entry.external_attr = (stat.S_IFREG | 0o644) << 16
            output.writestr(entry, path.read_bytes())
    with zipfile.ZipFile(target) as result:
        require(result.namelist() == list(files), "archive membership")
        for name, path in files.items():
            require(result.read(name) == path.read_bytes(), f"archive content: {name}")
    return {"filesIncludingManifest": len(files), "bytes": target.stat().st_size,
            "sha256": sha(target.read_bytes()), "manifestSha256": sha(files["manifest.json"].read_bytes())}


def rebuild(temp):
    revision, tree = run(ROOT, "git", "rev-parse", "HEAD", "HEAD^{tree}").decode().split()
    if subprocess.run(["git", "diff", "--quiet", revision, "--"], cwd=ROOT, timeout=30).returncode:
        raise ValueError("staging requires a clean tracked checkout at HEAD")
    source = temp / "checkout"
    # Reproduce from committed build inputs, excluding untracked and ignored files.
    tar = temp / "source.tar"
    run(ROOT, "git", "archive", "--format=tar", "-o", str(tar), revision, "--",
        ".", ":(exclude)evidence", ":(exclude)research")
    with tarfile.open(tar) as bundle:
        require(all(item.isfile() or item.isdir() for item in bundle), "nonregular Git member")
        bundle.extractall(source, filter="data")

    def bun(*args):
        return json.loads(run(source, "bun", *args))

    runtime = bun("scripts/js-runtime.mjs", "--require-qualified")
    run(source, "bun", "scripts/build.js")
    offline = bun("scripts/verify-offline.js")
    compare_tree(source / "dist", ROOT / "dist")
    checks = {}
    for name in ("tests/helpers/math-reference", "tests/helpers/physics-reference",
                 "scripts/check-refinement", "scripts/check-animation", "scripts/check-surface",
                 "scripts/check-terrain-region", "scripts/check-audio-replay", "scripts/check-agent-engine",
                 "tests/helpers/controller-benchmark", "tests/helpers/physics-benchmark"):
        checks[name.split("/")[-1]] = bun(name + ".mjs")

    agent, editor = temp / "agent", temp / "authoring"
    bun("scripts/agent.mjs", "pack", str(agent))
    bun("scripts/agent.mjs", "verify", str(agent))
    sample = (agent / "examples/compare.json").read_bytes()
    result = json.loads(run(agent, "bun", "scripts/agent-run.mjs", data=sample))
    require(result["ok"] and result["result"]["firstState"]["tick"] == 31, "agent comparison")
    bun("scripts/package-authoring.mjs", str(editor))
    hits = json.loads(run(editor, "bun", "-e", """
        import {chunkGrid} from './modules/chunk-grid/index.js';
        const grid=chunkGrid([{min:[-8,0,0],max:[0,1,1]}],8);
        console.log(JSON.stringify([-Number.MIN_VALUE,0].map(x=>grid.query([x,0,0],0))));
    """))
    require(hits == [[{"index": 0, "ring": 0}], []], "authoring SDK half-open face")
    archives = {}
    for name, folder in (("offline.zip", source / "dist"), ("agent.zip", agent),
                         ("authoring.zip", editor)):
        archives[name] = archive(folder, temp / name)
    return {"format": "qsol.vanillajs.refinement-stage.v1", "commit": revision, "tree": tree,
            "scope": "local CPU, package and SDK checks", "status": "EXECUTED",
            "runtime": runtime, "python": sys.version.split()[0], "offline": offline,
            "checks": checks, "archives": archives, "releaseAuthorized": False}


def stage(destination):
    require(not destination.resolve().is_relative_to(ROOT / "dist"), "stage outside dist")
    if destination.exists() or destination.is_symlink():
        raise FileExistsError(destination)
    with tempfile.TemporaryDirectory() as directory:
        temp = Path(directory)
        report = rebuild(temp)
        destination.mkdir()
        # No overwrite. An interrupted transfer has no completed report.
        for name, row in report["archives"].items():
            path = destination / name
            with (temp / name).open("rb") as src, path.open("xb") as out:
                shutil.copyfileobj(src, out)
            require(sha(path.read_bytes()) == row["sha256"], f"transfer mismatch: {name}")
        with (destination / "qualification.json").open("x") as out:
            json.dump(report, out, indent=2, allow_nan=False)
            out.write("\n")
        return report


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("new_directory", type=Path)
    try:
        print(json.dumps(stage(parser.parse_args().new_directory), indent=2, allow_nan=False))
    except subprocess.CalledProcessError as error:
        sys.stderr.buffer.write(error.stderr or error.stdout)
        raise
