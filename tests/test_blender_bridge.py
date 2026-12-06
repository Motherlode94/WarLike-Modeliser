import os
import subprocess
import unittest
from unittest.mock import patch
from bridge.blender_bridge import diagnose, resolve_blender, convert_packs
from pathlib import Path
from tempfile import TemporaryDirectory
import json

class BridgeTests(unittest.TestCase):
    @patch("bridge.blender_bridge.shutil.which", return_value="/tools/blender")
    @patch("bridge.blender_bridge.subprocess.run")
    def test_supported_version(self, run, which):
        run.return_value = subprocess.CompletedProcess([], 0, stdout="Blender 4.5.3\n", stderr="")
        result = diagnose("blender")
        self.assertEqual(result["version"], "4.5.3")
        self.assertTrue(result["conversionAvailable"])
        self.assertEqual(run.call_args.args[0][-1], "--version")
        self.assertFalse(run.call_args.kwargs["shell"])
        self.assertEqual(run.call_args.kwargs["timeout"], 15)

    @patch("bridge.blender_bridge.shutil.which", return_value="/tools/blender")
    @patch("bridge.blender_bridge.subprocess.run")
    def test_reject_old_or_unknown_version(self, run, which):
        for output in ["Blender 3.6.1", "unexpected"]:
            run.return_value = subprocess.CompletedProcess([], 0, stdout=output, stderr="")
            with self.assertRaises(RuntimeError):
                diagnose("blender")

    @patch("bridge.blender_bridge.shutil.which", return_value=None)
    def test_missing_installation(self, which):
        with patch.dict(os.environ, {}, clear=True):
            with self.assertRaises(RuntimeError):
                resolve_blender()
        with self.assertRaises(RuntimeError):
            resolve_blender("missing")

    @patch("bridge.blender_bridge.shutil.which", return_value="/tools/blender")
    @patch("bridge.blender_bridge.subprocess.run", side_effect=subprocess.TimeoutExpired("blender", 15))
    def test_timeout_propagates(self, run, which):
        with self.assertRaises(subprocess.TimeoutExpired):
            diagnose("blender")

    @patch("bridge.blender_bridge.diagnose", return_value={"executable": "blender"})
    @patch("bridge.blender_bridge.subprocess.run")
    def test_batch_contract(self, run, diagnostic):
        with TemporaryDirectory() as tmp:
            root = Path(tmp)
            archive = root / "pack.zip"
            archive.touch()
            output = root / "converted"
            def simulate(*args, **kwargs):
                output.mkdir()
                (output / "conversion-report.json").write_text(json.dumps({"files":[{"status":"converted"}]}))
            run.side_effect = simulate
            result = convert_packs([archive], output)
            self.assertEqual(result["converted"], 1)
            self.assertFalse(result["publicationAuthorized"])
            self.assertFalse(run.call_args.kwargs["shell"])
            self.assertIn(str(archive.resolve()), run.call_args.args[0])
            with self.assertRaises(FileExistsError):
                convert_packs([archive], output)

if __name__ == "__main__":
    unittest.main()
