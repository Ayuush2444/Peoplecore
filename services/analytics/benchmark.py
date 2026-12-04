"""Benchmark the calculations with synthetic facts."""
from time import perf_counter

from .main import WorkforceFacts, workforce

facts = WorkforceFacts(
    headcount=200, active=185, departments={"Operations": 185},
    scheduled=4000, attended=3850, absent=150, late=180, overtime_minutes=900,
    approved_leave_days=20, leave_remaining=180,
    trends=[{"month": "2026-01", "hires": 25, "exits": 10}],
)
started = perf_counter()
for _ in range(10000):
    result = workforce(facts)
    assert result["attendance_percentage"] == 96.25
    assert result["absenteeism_percentage"] == 3.75
    assert result["leave_utilization_percentage"] == 10
print(f"10000 verified calculations in {perf_counter() - started:.6f} seconds")

