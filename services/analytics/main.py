from typing import Annotated

from fastapi import FastAPI
from pydantic import BaseModel, ConfigDict, Field

app = FastAPI(title="PeopleCore Workforce Analytics", version="1.0.0")
Count = Annotated[int, Field(ge=0)]


class Month(BaseModel):
    month: str
    hires: Count
    exits: Count


class WorkforceFacts(BaseModel):
    model_config = ConfigDict(extra="forbid")
    headcount: Count
    active: Count
    departments: dict[str, Count]
    scheduled: Count
    attended: Count
    absent: Count
    late: Count
    overtime_minutes: Count
    approved_leave_days: Count
    leave_remaining: Count
    trends: list[Month]


def percentage(top: int, bottom: int) -> float | None:
    return round(top * 100 / bottom, 2) if bottom else None


@app.get("/health")
def health():
    return {"status": "up"}


@app.post("/api/v1/workforce")
def workforce(facts: WorkforceFacts):
    result = facts.model_dump()
    return result | {
        "attendance_percentage": percentage(facts.attended, facts.scheduled),
        "absenteeism_percentage": percentage(facts.absent, facts.scheduled),
        "leave_utilization_percentage": percentage(
            facts.approved_leave_days,
            facts.approved_leave_days + facts.leave_remaining,
        ),
        "formulas": {
            "attendance": "Attended completed shifts / completed scheduled shifts",
            "absenteeism": "Unattended completed shifts / completed scheduled shifts",
            "leave_utilization": "Approved paid leave days / (approved paid leave days + current balance)",
        },
    }

