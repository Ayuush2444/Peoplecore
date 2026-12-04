"""Run with python -m services.payroll.benchmark from the project root."""
import json
from decimal import Decimal
from time import perf_counter

from .engine import PayrollInput, calculate

entry = PayrollInput.model_validate({
    "start": "2026-11-01", "end": "2026-11-30", "payable_days": 20,
    "basic": "2000.00", "allowances": [{"label": "Housing", "amount": "600.00"}],
    "unpaid_days": "1", "tax_rate": "0.10",
})
iterations = 10_000
start = perf_counter()
for _ in range(iterations):
    result = calculate(entry)
    if result.net != Decimal("2250.00"):
        raise RuntimeError("Unexpected net amount")
print(json.dumps({
    "iterations": iterations, "elapsed_seconds": round(perf_counter() - start, 6),
    "input": entry.model_dump(mode="json"), "result": result.model_dump(mode="json"),
}, indent=2))

