"""WAR Blender Bridge MD.01: local CLI, no network listener or arbitrary Python execution."""
import argparse
import json
import os
import re
import shutil
import subprocess
from pathlib import Path

MIN_VERSION = (4, 5, 0)
VERSION = re.compile(r"^Blender (\d+)\.(\d+)\.(\d+)\b", re.MULTILINE)

def resolve_blender(explicit=None):
    if explicit:
        candidate = shutil.which(explicit)
        if not candidate:
            raise RuntimeError("Blender executable not found: " + explicit)
        return str(Path(candidate).resolve())
    configured = os.environ.get("WARLIKE_BLENDER")
    if configured:
        return resolve_blender(configured)
    candidate = shutil.which("blender")
    if candidate:
        return str(Path(candidate).resolve())
    raise RuntimeError("Install Blender 4.5 LTS or later; set WARLIKE_BLENDER or --blender.")

def diagnose(explicit=None):
    executable = resolve_blender(explicit)
    result = subprocess.run([executable, "--version"], shell=False,
                            capture_output=True, text=True, timeout=15, check=True)
    match = VERSION.search(result.stdout)
    if not match:
        raise RuntimeError("Unrecognized Blender version output.")
    version = tuple(map(int, match.groups()))
    if version < MIN_VERSION:
        raise RuntimeError("Blender 4.5.0 or later required.")
    return {"schema": "warlike.blender.bridge.v1", "available": True,
            "executable": executable, "version": ".".join(map(str, version)),
            "capabilities": ["version-diagnostic", "batch-fbx-to-glb"],
            "conversionAvailable": True}

def convert_packs(archives, output, explicit=None):
    info = diagnose(explicit)
    output = Path(output).resolve()
    repo = Path(__file__).resolve().parents[1]
    if output == repo or repo in output.parents:
        raise ValueError("Private output must be outside the repository.")
    if output.exists():
        raise FileExistsError(output)
    sources = [Path(p).resolve(strict=True) for p in archives]
    if not sources or len(set(sources)) != len(sources) or any(p.suffix.lower() != ".zip" for p in sources):
        raise ValueError("Provide unique ZIP archives.")
    script = Path(__file__).with_name("convert_animation_packs.py")
    subprocess.run([info["executable"], "--background", "--factory-startup",
                    "--python-exit-code", "1", "--python", str(script), "--",
                    "--output", str(output), *map(str, sources)],
                   shell=False, timeout=3600, check=True, stdout=subprocess.DEVNULL)
    report = json.loads((output / "conversion-report.json").read_text(encoding="utf-8"))
    rows = report["files"]
    if not rows or any(r["status"] != "converted" for r in rows):
        raise RuntimeError("Conversion incomplete.")
    return {"schema": "warlike.blender.bridge.v1", "converted": len(rows),
            "report": str(output / "conversion-report.json"),
            "publicationAuthorized": False, "retargetValidated": False}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--blender", help="Path to installed Blender executable")
    parser.add_argument("command", choices=["diagnose", "convert-packs"])
    parser.add_argument("--output", type=Path)
    parser.add_argument("--archive", action="append", default=[])
    args = parser.parse_args()
    try:
        if args.command == "convert-packs":
            if not args.output or not args.archive:
                parser.error("convert-packs requires --output and --archive")
            result = convert_packs(args.archive, args.output, args.blender)
        else:
            result = diagnose(args.blender)
        print(json.dumps(result, ensure_ascii=False))
        return 0
    except (RuntimeError, ValueError, OSError, subprocess.SubprocessError) as error:
        print(json.dumps({"schema": "warlike.blender.bridge.v1",
                          "available": False, "error": str(error)}))
        return 1

if __name__ == "__main__":
    raise SystemExit(main())
