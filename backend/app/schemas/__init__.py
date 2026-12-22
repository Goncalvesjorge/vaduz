from datetime import datetime, timedelta, timezone
from uuid import UUID

from pydantic import AwareDatetime, BaseModel, ConfigDict, Field, field_validator, model_validator


class In(BaseModel):
    model_config = ConfigDict(extra="forbid", allow_inf_nan=False)


class Out(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class Token(BaseModel):
    access_token: str
    token_type: str = "bearer"


class TelemetryIn(In):
    device_imei: str = Field(pattern=r"^\d{15}$")
    recorded_at: AwareDatetime
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    speed_kmh: float = Field(ge=0, le=400)
    ignition: bool
    fuel_level_pct: float = Field(ge=0, le=100)

    @field_validator("recorded_at")
    @classmethod
    def not_future(cls, v: datetime) -> datetime:
        if v > datetime.now(timezone.utc) + timedelta(minutes=5):
            raise ValueError("recorded_at no futuro")
        return v


class RefuelIn(In):
    vehicle_id: UUID
    reported_liters: float = Field(ge=0.1, le=2000)
    reported_cost_cents: int = Field(ge=0, le=10**10, strict=True)
    odometer_km: int | None = Field(None, ge=0, le=10_000_000)
    lat: float | None = Field(None, ge=-90, le=90)
    lon: float | None = Field(None, ge=-180, le=180)

    @model_validator(mode="after")
    def both_coords(self):
        if (self.lat is None) != (self.lon is None):
            raise ValueError("informe lat e lon juntos")
        return self


class RefuelOut(Out):
    id: UUID
    vehicle_id: UUID
    reported_liters: float
    reported_cost_cents: int
    odometer_km: int | None
    reported_at: datetime
    match_status: str


class RefuelAuditOut(RefuelOut):
    driver_id: UUID
    detected_liters_delta: float | None
    audit_notes: str | None


class VehicleOut(Out):
    id: UUID
    plate: str
    model: str | None
    tank_capacity_liters: float
    current_geofence_state: str
    last_seen_at: datetime | None


class UserOut(Out):
    name: str
    role: str


class SummaryOut(BaseModel):
    vehicles: int
    out_of_bounds: int
    open_alerts: int
    fuel_cost_cents: int


class GeofenceIn(In):
    name: str = Field("Base", min_length=1, max_length=100)
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)
    radius_meters: float = Field(80000, gt=0, le=2_000_000)


class AlertOut(Out):
    id: UUID
    vehicle_id: UUID
    type: str
    message: str
    resolved: bool
    created_at: datetime
