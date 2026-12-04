from decimal import Decimal

import pytest
from fastapi.testclient import TestClient

from services.payroll.engine import PayrollInput, calculate
from services.payroll.main import app

CLIENT = TestClient(app)
PERIOD = {"start": "2026-11-01", "end": "2026-11-30", "payable_days": 20}


def test_breakdown_and_repeatability():
    payload = PERIOD | {
        "basic": "2000.00",
        "allowances": [{"label": "Housing", "amount": "600.00"}],
        "bonuses": [{"label": "Recognition", "amount": "50.00"}],
        "deductions": [{"label": "Adjustment", "amount": "25.00"}],
        "overtime_hours": "0.005", "overtime_rate": "1.00",
        "unpaid_days": "1", "tax_rate": "0.10",
    }
    first = CLIENT.post("/api/v1/calculate", json=payload)
    second = CLIENT.post("/api/v1/calculate", json=payload)
    assert first.status_code == second.status_code == 200
    assert first.json() == second.json()
    result = first.json()
    assert result["gross"] == "2650.01"
    assert result["total_deductions"] == "380.00"
    assert result["net"] == "2270.01"
    assert result["earnings"][-1]["amount"] == "0.01"


@pytest.mark.parametrize("changes", [
    {"basic": "-1"}, {"basic": "1.001"}, {"unpaid_days": "21"},
    {"end": "2026-10-31"}, {"tax_rate": "1.01"}, {"payable_days": 0},
    {"deductions": [{"label": "Too high", "amount": "1001.00"}]},
])
def test_invalid_inputs(changes):
    result = CLIENT.post("/api/v1/calculate", json=PERIOD | {"basic": "1000.00"} | changes)
    assert result.status_code == 422


@pytest.mark.parametrize("basic", ["0.00", "99999999999999.99"])
def test_boundary_values(basic):
    result = calculate(PayrollInput.model_validate(PERIOD | {"basic": basic}))
    assert result.net == Decimal(basic)


def test_leap_day_period_and_invalid_non_leap_date():
    leap = {"start": "2028-02-29", "end": "2028-02-29", "payable_days": 1, "basic": "80.00"}
    ok = CLIENT.post("/api/v1/calculate", json=leap)
    assert ok.status_code == 200
    assert ok.json()["net"] == "80.00"
    assert CLIENT.post("/api/v1/calculate", json=leap | {"start": "2027-02-29"}).status_code == 422
