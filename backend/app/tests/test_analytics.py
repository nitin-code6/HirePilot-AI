import unittest
from app.services.analytics_aggregator import AnalyticsAggregator

class TestAnalyticsAggregator(unittest.TestCase):
    def test_zero_applied(self):
        res = AnalyticsAggregator.calculate_funnel_conversion(0, 0, 0, 0)
        self.assertEqual(res["screen_rate"], 0.0)

    def test_conversion_calculation(self):
        res = AnalyticsAggregator.calculate_funnel_conversion(100, 75, 25, 5)
        self.assertEqual(res["screen_rate"], 75.0)
        self.assertEqual(res["interview_rate"], 25.0)
        self.assertEqual(res["hire_rate"], 5.0)

if __name__ == "__main__":
    unittest.main()


def test_last_n_months_crosses_year_boundary():
    from datetime import datetime
    from app.api.v1.analytics import last_n_months
    assert last_n_months(datetime(2026, 2, 10), 4) == [(2025, 11), (2025, 12), (2026, 1), (2026, 2)]


def test_build_trends_counts_real_dates_only():
    from datetime import datetime
    from app.api.v1.analytics import build_trends
    now = datetime(2026, 12, 8)
    trends = build_trends(
        now,
        application_dates=[datetime(2026, 12, 1), datetime(2026, 11, 3), datetime(2025, 1, 1), None],
        interview_dates=[datetime(2026, 11, 26)],
        hire_dates=[],
    )
    assert [t["month"] for t in trends] == ["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"]
    assert trends[-1]["applications"] == 1 and trends[-2]["applications"] == 1
    assert trends[-2]["interviews"] == 1
    assert sum(t["hires"] for t in trends) == 0


def test_rate_is_none_without_data():
    from app.api.v1.analytics import rate
    assert rate(0, 0) is None
    assert rate(1, 4) == 25.0
