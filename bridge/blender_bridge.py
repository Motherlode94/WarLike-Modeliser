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
            "capabilities": ["version-diagnostic"],
            "conversionAvailable": False}

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--blender", help="Path to installed Blender executable")
    parser.add_argument("command", choices=["diagnose"])
    args = parser.parse_args()
    try:
        print(json.dumps(diagnose(args.blender), ensure_ascii=False))
        return 0
    except (RuntimeError, OSError, subprocess.SubprocessError) as error:
        print(json.dumps({"schema": "warlike.blender.bridge.v1",
                          "available": False, "error": str(error)}))
        return 1

if __name__ == "__main__":
    raise SystemExit(main())
