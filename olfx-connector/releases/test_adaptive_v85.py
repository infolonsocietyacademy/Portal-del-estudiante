"""Test candidate without importing MT5, local configuration or credentials."""
import ast
from pathlib import Path
import time
import unittest

SOURCE = Path(__file__).with_name("olfx_agent_v85.py").read_text(encoding="utf-8")
TREE = ast.parse(SOURCE)
NODE = next(n for n in TREE.body if isinstance(n, ast.ClassDef) and n.name == "AdaptiveCadence")
NS = {"physical_memory_snapshot": lambda: None, "time": time}
exec(compile(ast.Module(body=[NODE], type_ignores=[]), "<cadence>", "exec"), NS)
Cadence = NS["AdaptiveCadence"]


class AdaptiveTests(unittest.TestCase):
    def setUp(self):
        self.t = 0
        self.sample = (60, 3200, 4000)
        self.c = Cadence(lambda: self.sample, lambda: self.t)

    def set(self, sample):
        self.t += 5
        self.sample = sample
        return self.c.refresh()

    def test_normal_60(self):
        self.assertEqual(self.c.refresh(), "normal")
        self.assertTrue(self.c.admit())
        self.assertFalse(self.c.admit(True))

    def test_all_tiers(self):
        for pct, mode in [(40,"fast"),(55,"normal"),(65,"adaptive"),(80,"protect"),(94,"critical")]:
            self.assertEqual(self.set((pct, 1000, 1000)), mode)

    def test_hysteresis(self):
        self.assertEqual(self.set((91, 1000, 1000)), "critical")
        self.assertEqual(self.set((88, 1000, 1000)), "critical")
        self.assertEqual(self.set((86, 1000, 1000)), "protect")
        self.assertEqual(self.set((72, 1000, 1000)), "adaptive")

    def test_commit_and_memory_floor(self):
        self.assertEqual(self.set((45, 400, 2000)), "critical")
        self.assertFalse(self.c.admit())
        self.assertEqual(self.set((45, 600, 2000)), "critical")
        self.assertEqual(self.set((45, 2000, 400)), "critical")
        self.assertEqual(self.set((45, 2000, 2000)), "fast")
        self.assertEqual(self.set((45, 700, 2000)), "protect")

    def test_unknown_preserves_protection(self):
        self.set((95, 200, 200))
        self.assertEqual(self.set(None), "critical")
        self.assertEqual(self.set((50, 3000, 3000)), "normal")
        self.assertEqual(self.set(None), "normal")

    def test_cached_sample(self):
        self.c.refresh()
        self.sample = (99, 100, 100)
        self.assertEqual(self.c.refresh(), "normal")
        self.t += 5
        self.assertEqual(self.c.refresh(), "critical")

    def test_backpressure_and_secondary(self):
        self.set((95, 300, 300))
        self.assertFalse(self.c.secondary_allowed())
        self.assertEqual(self.c.idle_interval(False), 10)
        self.assertFalse(self.c.admit())
        self.set((80, 1000, 1000))
        self.assertTrue(self.c.admit())
        self.assertFalse(self.c.secondary_allowed())
        self.set((55, 2000, 2000))
        self.assertTrue(self.c.secondary_allowed())

    def test_protocol_preserved(self):
        self.assertIn('RELEASE_SEQUENCE = 4', SOURCE)
        self.assertIn('MAX_WORKERS = 1', SOURCE)
        self.assertIn('SMART_VERSION = "8.1"', SOURCE)
        self.assertIn("'capacity':1 if can_claim else 0", SOURCE)
        self.assertIn("OLFX_RELEASE_READY", SOURCE)
        self.assertIn("release_control.maybe_stage", SOURCE)

TREND = next(n for n in TREE.body if isinstance(n, ast.ClassDef) and n.name == "ProcessMemoryTrend")
NS["process_memory_mib"] = lambda: None
exec(compile(ast.Module(body=[TREND], type_ignores=[]), "<trend>", "exec"), NS)
Trend = NS["ProcessMemoryTrend"]


class TrendTests(unittest.TestCase):
    def test_growth_and_throttle(self):
        t, private = 0, 100
        monitor = Trend("test", lambda: (80, private), lambda: t)
        for i in range(6):
            t, private = i*60, 100+i*32
            self.assertEqual(monitor.sample(), i == 5)
        t += 60
        private += 32
        self.assertFalse(monitor.sample())
        self.assertEqual(len(monitor.samples), 6)

    def test_stable_and_missing(self):
        t, reading = 0, (80, 100)
        monitor = Trend("test", lambda: reading, lambda: t)
        for i in range(8):
            t = i*60
            self.assertFalse(monitor.sample())
        t += 60
        reading = None
        self.assertFalse(monitor.sample())
        self.assertEqual(monitor.samples, [])


if __name__ == "__main__":
    unittest.main()
