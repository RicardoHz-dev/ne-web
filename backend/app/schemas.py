"""Contratos JSON públicos para el frontend."""
from typing import Literal
from pydantic import BaseModel, field_validator
from .catalog import PERIOD_PATTERN, REPORTS

RowStatus = Literal["OK", "ADVERTENCIA", "ERROR", "PENDIENTE"]

class DeliveryCreate(BaseModel):
    report: str
    period: str

    @field_validator("report")
    @classmethod
    def known_report(cls, v: str) -> str:
        v = v.strip().upper()
        if v not in REPORTS:
            raise ValueError(f"Código desconocido: {v}. Valores: {', '.join(REPORTS)}")
        return v

    @field_validator("period")
    @classmethod
    def valid_period(cls, v: str) -> str:
        if not PERIOD_PATTERN.fullmatch(v):
            raise ValueError("El período debe ser YYYYMM con un mes de 01 a 12")
        return v

class ResultRow(BaseModel):
    sheet: str
    code: str
    link: str
    status: RowStatus
    detail: str

class ValidationIssue(BaseModel):
    code: str
    sheet: str
    level: Literal["ERROR", "ADVERTENCIA"]
    message: str

class ValidationResponse(BaseModel):
    delivery_id: int
    kind: Literal["excel", "word"]
    status: Literal["VALIDADO", "ERROR"]
    can_process: bool
    rows: list[ResultRow]
    issues: list[ValidationIssue]
    metrics: dict[str, int]
    message: str
