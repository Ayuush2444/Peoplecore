from datetime import date
from decimal import ROUND_HALF_UP, Decimal
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, model_validator

CENT = Decimal("0.01")
Money = Annotated[Decimal, Field(ge=0, max_digits=16, decimal_places=2)]
Units = Annotated[Decimal, Field(ge=0, max_digits=8, decimal_places=3)]
Label = Annotated[str, Field(min_length=1, max_length=80)]


class StrictModel(BaseModel):
    model_config = ConfigDict(extra="forbid")


class Component(StrictModel):
    label: Label
    amount: Money


class PayrollInput(StrictModel):
    start: date
    end: date
    basic: Money
    allowances: list[Component] = Field(default_factory=list, max_length=100)
    bonuses: list[Component] = Field(default_factory=list, max_length=100)
    deductions: list[Component] = Field(default_factory=list, max_length=100)
    overtime_hours: Units = Decimal(0)
    overtime_rate: Money = Decimal(0)
    unpaid_days: Units = Decimal(0)
    payable_days: int = Field(gt=0, le=366, strict=True)
    tax_rate: Annotated[Decimal, Field(ge=0, le=1, decimal_places=6)] = Decimal(0)

    @model_validator(mode="after")
    def validate_period(self):
        days = (self.end - self.start).days + 1
        if not 1 <= days <= 366 or self.payable_days > days:
            raise ValueError("Invalid payroll period or payable day count")
        if self.unpaid_days > self.payable_days:
            raise ValueError("Unpaid days exceed payable days")
        return self


class Line(StrictModel):
    label: str
    amount: Decimal


class PayrollResult(StrictModel):
    earnings: list[Line]
    deductions: list[Line]
    gross: Decimal
    total_deductions: Decimal
    net: Decimal
    ruleset: str = "demo-v1"


def money(amount: Decimal) -> Decimal:
    return amount.quantize(CENT, rounding=ROUND_HALF_UP)


def calculate(entry: PayrollInput) -> PayrollResult:
    earnings = [
        Line(label="Basic", amount=money(entry.basic)),
        *(Line(label=item.label, amount=money(item.amount)) for item in entry.allowances + entry.bonuses),
        Line(label="Overtime", amount=money(entry.overtime_hours * entry.overtime_rate)),
    ]
    gross = sum((line.amount for line in earnings), Decimal("0.00"))
    unpaid = money(entry.basic * entry.unpaid_days / entry.payable_days)
    deductions = [
        *(Line(label=item.label, amount=money(item.amount)) for item in entry.deductions),
        Line(label="Unpaid leave", amount=unpaid),
        Line(label="Demo tax", amount=money((gross - unpaid) * entry.tax_rate)),
    ]
    total = sum((line.amount for line in deductions), Decimal("0.00"))
    if total > gross:
        raise ValueError("Deductions exceed gross pay")
    return PayrollResult(
        earnings=earnings, deductions=deductions, gross=gross,
        total_deductions=total, net=gross - total,
    )

