"""Check cron schedule behavior at real wall-clock discontinuities."""
from datetime import datetime, timezone
import unittest

from backend.services.schedule_time import resolve_occurrence, validate_timezone


class WallClockTests(unittest.TestCase):
    def test_gap_skips_nonexistent_local_time(self):
        result = resolve_occurrence(
            "30 2 * * *", "America/New_York",
            after=datetime(2025, 3, 9, 5, tzinfo=timezone.utc),
            gap_policy="skip",
        )
        self.assertTrue(result["gap_shifted"])
        self.assertEqual(result["utc_instant"], "2025-03-10T06:30:00+00:00")

    def test_fold_selects_distinct_instants_for_same_wall_time(self):
        for policy, hour in [("first", "05"), ("second", "06")]:
            with self.subTest(policy=policy):
                result = resolve_occurrence(
                    "30 1 * * *", "America/New_York",
                    after=datetime(2025, 11, 2, 4, tzinfo=timezone.utc),
                    fold_policy=policy,
                )
                self.assertTrue(result["fold_ambiguous"])
                self.assertEqual(result["utc_instant"], f"2025-11-02T{hour}:30:00+00:00")

    def test_unknown_timezone_is_rejected(self):
        with self.assertRaises(ValueError):
            validate_timezone("Invalid/Nowhere")
