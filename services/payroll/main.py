from fastapi import FastAPI, HTTPException

from .engine import PayrollInput, PayrollResult, calculate

app = FastAPI(title="PeopleCore Demo Payroll", version="1.0.0")


@app.get("/health")
def health():
    return {"status": "up"}


@app.post("/api/v1/calculate", response_model=PayrollResult)
def calculate_payroll(entry: PayrollInput):
    try:
        return calculate(entry)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error

