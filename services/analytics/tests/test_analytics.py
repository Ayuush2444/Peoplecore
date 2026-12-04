from fastapi.testclient import TestClient

from services.analytics.main import app

CLIENT = TestClient(app)
FACTS = {
    "headcount": 10, "active": 9, "departments": {"Finance": 9},
    "scheduled": 20, "attended": 15, "absent": 5, "late": 4,
    "overtime_minutes": 165, "approved_leave_days": 8, "leave_remaining": 24,
    "trends": [{"month": "2026-01", "hires": 2, "exits": 1}],
}


def test_workforce_ratios():
    response = CLIENT.post("/api/v1/workforce", json=FACTS)
    assert response.status_code == 200
    assert response.json()["attendance_percentage"] == 75
    assert response.json()["absenteeism_percentage"] == 25
    assert response.json()["leave_utilization_percentage"] == 25


def test_no_denominator_and_invalid_negative():
    none = FACTS | {"scheduled": 0, "attended": 0, "absent": 0}
    assert CLIENT.post("/api/v1/workforce", json=none).json()["attendance_percentage"] is None
    assert CLIENT.post("/api/v1/workforce", json=FACTS | {"scheduled": -1}).status_code == 422

