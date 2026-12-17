"""Offline tests of the same two placeholders used by the Devices download."""
import base64
import json
import os
import queue
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

ROOT = Path(__file__).parent
DEVICE = dict(id="demo", name="اختبار", device_ip="192.0.2.11", serial="demo",
              sync_url="https://example.invalid/api/public/zk-sync", device_key="test-only")


def bundle():
    source = (ROOT / "multi_agent_bundle.py").read_text(encoding="utf-8")
    configs = json.dumps([DEVICE]).encode()
    source = source.replace("__DEVICE_CONFIGS_B64__", base64.b64encode(configs).decode())
    source = source.replace("__AGENT_SOURCE_B64__", base64.b64encode((ROOT / "agent.py").read_bytes()).decode())
    namespace = {"__name__": "test_bundle"}
    exec(source, namespace)
    return namespace


class AgentTest(unittest.TestCase):
    def setUp(self):
        self.app = bundle()
        folder = tempfile.TemporaryDirectory()
        self.addCleanup(folder.cleanup)
        self.app["data_root"] = lambda: Path(folder.name)
        self.script, self.config = self.app["prepare_device"](DEVICE)
        (self.script.parent / "zk.py").write_text("""
from datetime import datetime, timezone
from types import SimpleNamespace
class ZK:
    def __init__(self, *args, **kwargs): pass
    def connect(self): return self
    def get_serialnumber(self): return "demo"
    def get_attendance(self):
        return [SimpleNamespace(user_id="private-pin", timestamp=datetime(2026,1,1,tzinfo=timezone.utc))]
    def disconnect(self): pass
""", encoding="utf-8")
        (self.script.parent / "requests.py").write_text("""
import os
class Session:
    def post(self, *args, **kwargs): return self
    def raise_for_status(self):
        if os.environ.get("FAIL"): raise RuntimeError("offline")
    def json(self): return dict(inserted=1, duplicates=0, unmatched=0)
""", encoding="utf-8")

    def cycle(self, fail=False, monitored=True):
        env = dict(os.environ, ZKTECO_DASHBOARD=str(int(monitored)), FAIL="1" if fail else "")
        with subprocess.Popen([sys.executable, str(self.script), str(self.config), "--once"],
                              env=env, stdout=subprocess.PIPE, text=True, encoding="utf-8") as proc:
            events = queue.SimpleQueue()
            if monitored:
                self.app["forward_events"](proc, "demo", events)
            else:
                self.assertIn("Sync acknowledged", proc.stdout.read())
            self.assertEqual(proc.wait(timeout=10), int(fail))
        return [events.get_nowait()[1:3] for _ in range(events.qsize())]

    def test_failed_upload_replays_without_exposing_records(self):
        self.assertEqual(self.cycle(True), [("reading", None), ("uploading", None), ("failed", None)])
        db = sqlite3.connect(self.config.parent / "agent_queue.sqlite3")
        self.addCleanup(db.close)
        self.assertEqual(db.execute("SELECT count(*) FROM queue").fetchone()[0], 1)
        self.assertEqual(self.cycle()[-1], ("synced", (1, 0, 0)))
        self.assertEqual(db.execute("SELECT count(*) FROM queue").fetchone()[0], 0)
        self.assertEqual(self.cycle(), [("reading", None), ("synced", (0, 0, 0))])

    def test_console_keeps_existing_logs(self):
        self.cycle(monitored=False)

    def test_supervisor_receives_status_and_stops_child(self):
        from threading import Event, Thread
        stop, events = Event(), queue.SimpleQueue()
        self.app["ensure_dependencies"] = lambda: True
        self.app["probe"] = lambda _: True
        finished = []
        worker = Thread(target=lambda: finished.append(self.app["supervise"](stop, events)))
        worker.start()
        try:
            stages = [events.get(timeout=10)[1] for _ in range(4)]
            self.assertEqual(stages, ["starting", "reading", "uploading", "synced"])
        finally:
            stop.set()
            worker.join(timeout=15)
        self.assertEqual(finished, [0])

    def test_unavailable_device_never_starts_agent(self):
        from threading import Event
        stop, events = Event(), queue.SimpleQueue()
        self.app["ensure_dependencies"] = lambda: True
        self.app["probe"] = lambda _: False
        with patch.object(stop, "wait", side_effect=lambda _: stop.set()), patch("subprocess.Popen") as start:
            self.assertEqual(self.app["supervise"](stop, events), 0)
            start.assert_not_called()
        self.assertEqual(events.get_nowait()[1], "offline")


if __name__ == "__main__":
    unittest.main()
