"""Espelho de database/schema.sql (somente colunas usadas)."""
from datetime import datetime
from uuid import UUID, uuid4

from geoalchemy2 import Geography
from sqlalchemy import BigInteger, DateTime, ForeignKey, Numeric, func
from sqlalchemy.dialects.postgresql import ENUM
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


def pg_enum(name: str, *values: str) -> ENUM:
    return ENUM(*values, name=name, create_type=False)


Num = Numeric(10, 2, asdecimal=False)
Point = Geography("POINT", srid=4326, spatial_index=False)
TZ = DateTime(timezone=True)


class PK:
    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)


class Owned(PK):
    tenant_id: Mapped[UUID] = mapped_column(ForeignKey("tenants.id"))


class OfVehicle(Owned):
    vehicle_id: Mapped[UUID] = mapped_column(ForeignKey("vehicles.id"))


class Tenant(PK, Base):
    __tablename__ = "tenants"
    name: Mapped[str]


class User(Owned, Base):
    __tablename__ = "users"
    name: Mapped[str]
    email: Mapped[str] = mapped_column(unique=True)
    password_hash: Mapped[str]
    role: Mapped[str] = mapped_column(pg_enum("user_role", "DRIVER", "MANAGER"))
    active: Mapped[bool] = mapped_column(default=True)


class Vehicle(Owned, Base):
    __tablename__ = "vehicles"
    driver_id: Mapped[UUID | None] = mapped_column(ForeignKey("users.id"))
    plate: Mapped[str]
    model: Mapped[str | None]
    brand: Mapped[str | None]
    device_imei: Mapped[str | None] = mapped_column(unique=True)
    tank_capacity_liters: Mapped[float | None] = mapped_column(Num)
    current_geofence_state: Mapped[str] = mapped_column(
        pg_enum("geofence_state", "INSIDE", "OUT_OF_BOUNDS"), default="INSIDE")
    last_seen_at: Mapped[datetime | None] = mapped_column(TZ)
    last_recorded_at: Mapped[datetime | None] = mapped_column(TZ)
    active: Mapped[bool] = mapped_column(default=True)


    @property
    def has_tracker(self) -> bool:
        return self.device_imei is not None


class Geofence(OfVehicle, Base):
    __tablename__ = "geofences"
    name: Mapped[str]
    center_point = mapped_column(Point, nullable=False)
    radius_meters: Mapped[float] = mapped_column(Num, default=80000)
    active: Mapped[bool] = mapped_column(default=True)


class TelemetryLog(Base):
    __tablename__ = "telemetry_logs"
    vehicle_id: Mapped[UUID] = mapped_column(ForeignKey("vehicles.id"), primary_key=True)
    recorded_at: Mapped[datetime] = mapped_column(TZ, primary_key=True)
    location = mapped_column(Point, nullable=False)
    speed_kmh: Mapped[float] = mapped_column(Num)
    ignition: Mapped[bool]
    fuel_level_raw_pct: Mapped[float | None] = mapped_column(Num)
    fuel_level_filtered_pct: Mapped[float | None] = mapped_column(Num)


class Refuel(OfVehicle, Base):
    __tablename__ = "refuel_reports"
    driver_id: Mapped[UUID] = mapped_column(ForeignKey("users.id"))
    reported_liters: Mapped[float] = mapped_column(Num)
    reported_cost_cents: Mapped[int] = mapped_column(BigInteger)
    odometer_km: Mapped[int | None]
    reported_location = mapped_column(Point, nullable=True)
    reported_at: Mapped[datetime] = mapped_column(TZ)
    match_status: Mapped[str] = mapped_column(pg_enum(
        "refuel_match_status", "PENDING", "MATCHED", "DIVERGENT"), default="PENDING")
    detected_liters_delta: Mapped[float | None] = mapped_column(Num)
    audit_notes: Mapped[str | None]


class FuelEvent(OfVehicle, Base):
    __tablename__ = "fuel_events"
    event_type: Mapped[str] = mapped_column(
        pg_enum("fuel_event_type", "REFUEL", "DRAIN", "CONSUMPTION"))
    liters_delta: Mapped[float] = mapped_column(Num)
    occurred_at: Mapped[datetime] = mapped_column(TZ)


class Alert(OfVehicle, Base):
    __tablename__ = "alerts"
    type: Mapped[str] = mapped_column(pg_enum(
        "alert_type", "GEOFENCE_EXIT", "FUEL_DIVERGENCE", "POWER_CUT", "SIGNAL_LOST"))
    message: Mapped[str]
    resolved: Mapped[bool] = mapped_column(default=False)
    created_at: Mapped[datetime] = mapped_column(TZ, server_default=func.now())
