import json
import tempfile
import time
import unittest
from pathlib import Path
from unittest.mock import patch

import website_retention as wr


class Retention(unittest.TestCase):
    def setUp(self):
        tmp = tempfile.TemporaryDirectory()
        self.addCleanup(tmp.cleanup)
        base = Path(tmp.name).resolve()
        self.root = base / "website-preview"
        self.root.mkdir()
        self.live = None
        self.health = "ok"
        self.version = "site"
        started = (time.monotonic() - 60) * 1_000_000
        mocks = patch.multiple(
            wr,
            ROOT=self.root,
            STATE=base / "state.json",
            running=lambda: (self.live, 1, started),
            get_json=lambda url: {"status": self.health, "version": self.version},
        )
        mocks.start()
        self.addCleanup(mocks.stop)
        self.old = self.create("100-1")
        self.previous = self.create("105-1")
        self.live = self.create("107-1")

    def create(self, name):
        time.sleep(0.01)
        path = self.root / name
        for item in wr.FILES:
            target = path / item
            target.parent.mkdir(exist_ok=True, parents=True)
            target.write_text(
                json.dumps({"name": "open-workshop-website", "version": "site"})
            )
        return path

    def test_preview_rotation_restart_and_rollback(self):
        wr.rotate(False, self.previous.name)
        self.assertTrue(self.old.exists())
        self.assertFalse(wr.STATE.exists())
        wr.rotate(True, self.previous.name)
        self.assertFalse(self.old.exists())
        wr.rotate(True)
        self.assertTrue(self.previous.exists())
        current = self.live
        self.live = self.create("108-1")
        wr.rotate(True)
        self.assertFalse(self.previous.exists())
        self.assertTrue(current.exists())
        self.live = current
        wr.rotate(True)
        self.assertEqual(json.loads(wr.STATE.read_text()), ["107-1", "108-1"])

    def test_skip_staged_unknown_symlink_and_incomplete(self):
        foreign = self.create("foreign")
        incomplete = self.create("205-1")
        (incomplete / "bin/node").unlink()
        link = self.root / "206-1"
        link.symlink_to(foreign, target_is_directory=True)
        self.live = self.create("207-1")
        staged = self.create("208-1")
        wr.rotate(True, self.previous.name)
        for directory in (self.previous, self.live, foreign, incomplete, link, staged):
            self.assertTrue(directory.is_dir())

    def test_fail_closed(self):
        with self.assertRaises(RuntimeError):
            wr.rotate(True)
        with self.assertRaises(RuntimeError):
            wr.rotate(True, "999-1")
        for self.health, self.version in [("down", "site"), ("ok", "other")]:
            with self.assertRaises(RuntimeError):
                wr.rotate(True, self.previous.name)
        self.assertFalse(wr.STATE.exists())
        self.assertTrue(self.old.exists())

    def test_rapid_switch(self):
        with patch.object(
            wr, "running", side_effect=[(self.live, 1, 1), (self.previous, 2, 2)]
        ):
            with self.assertRaises(RuntimeError):
                wr.rotate(True, self.previous.name)
        self.assertTrue(self.old.exists())
        self.assertFalse(wr.STATE.exists())
