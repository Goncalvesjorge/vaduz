from datetime import datetime, timedelta, timezone
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query
from fastapi.security import OAuth2PasswordRequestForm
from geoalchemy2 import WKTElement
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert

from .. import schemas as s
from ..core import security as sec
from ..core.db import DB
from ..models import Alert, Geofence, Refuel, TelemetryLog, User, Vehicle
from ..services import fuel, geofencing

router = APIRouter()
Limit = Annotated[int, Query(ge=1, le=200)]
Offset = Annotated[int, Query(ge=0, le=1_000_000)]


def point(lat: float, lon: float) -> WKTElement:
    return WKTElement(f"POINT({lon} {lat})", srid=4326)  # WKT é lon lat


def lock_vehicle(db, *where) -> Vehicle:
    # o lock serializa o processamento por veículo
    vehicle = db.scalar(select(Vehicle).where(Vehicle.active, *where)
                       .with_for_update(key_share=True))  # FOR NO KEY UPDATE
    if not vehicle:
        raise HTTPException(404, "Veículo não encontrado")
    return vehicle


@router.post("/token", response_model=s.Token, tags=["auth"])
def login(form: Annotated[OAuth2PasswordRequestForm, Depends()], db: DB):
    user = db.scalar(select(User).where(
        func.lower(User.email) == form.username.lower()))
    valid = sec.hasher.verify(form.password,
                              user.password_hash if user else sec.DUMMY_HASH)
    if not user or not valid or not user.active:
        raise HTTPException(401, "E-mail ou senha inválidos",
                            {"WWW-Authenticate": "Bearer"})
    return s.Token(access_token=sec.create_token(user.id))


@router.post("/telemetry", status_code=202, tags=["telemetry"],
             dependencies=[Depends(sec.device_auth)])
def telemetry(data: s.TelemetryIn, db: DB):
    # IMEI é único global; o tenant vem do veículo, nunca do payload
    vehicle = lock_vehicle(db, Vehicle.device_imei == data.device_imei)
    position = point(data.lat, data.lon)
    inserted = db.scalar(insert(TelemetryLog).values(
        vehicle_id=vehicle.id, recorded_at=data.recorded_at,
        location=position, speed_kmh=data.speed_kmh,
        ignition=data.ignition, fuel_level_raw_pct=data.fuel_level_pct,
    ).on_conflict_do_nothing(index_elements=["vehicle_id", "recorded_at"])
        .returning(TelemetryLog.recorded_at))
    if inserted is None:
        return {"status": "duplicate"}
    vehicle.last_seen_at = datetime.now(timezone.utc)
    # pacote atrasado é gravado, mas não muda o estado da cerca
    if not vehicle.last_recorded_at or data.recorded_at > vehicle.last_recorded_at:
        vehicle.last_recorded_at = data.recorded_at
        geofencing.check_exit(db, vehicle, position)
    fuel.consolidate(db, vehicle, db.get(TelemetryLog, (vehicle.id, inserted)))
    db.flush()
    fuel.audit_pending(db, vehicle, data.recorded_at)
    db.commit()
    return {"status": "accepted"}


@router.get("/vehicles", response_model=list[s.VehicleOut], tags=["vehicles"])
def vehicles(user: sec.CurrentUser, db: DB, limit: Limit = 100, offset: Offset = 0):
    query = select(Vehicle).where(Vehicle.tenant_id == user.tenant_id, Vehicle.active)
    if user.role != "MANAGER":
        query = query.where(Vehicle.driver_id == user.id)
    return db.scalars(query.order_by(Vehicle.plate).limit(limit).offset(offset)).all()


@router.put("/vehicles/{vehicle_id}/geofence", status_code=204, tags=["vehicles"])
def set_geofence(vehicle_id: UUID, data: s.GeofenceIn, user: sec.Manager, db: DB):
    vehicle = lock_vehicle(db, Vehicle.id == vehicle_id,
                           Vehicle.tenant_id == user.tenant_id)
    fences = db.scalars(select(Geofence).where(
        Geofence.vehicle_id == vehicle_id, Geofence.tenant_id == user.tenant_id,
        Geofence.active)).all()
    for old in fences:
        old.active = False
    db.flush()  # libera o índice único antes de inserir a nova
    db.add(Geofence(tenant_id=user.tenant_id, vehicle_id=vehicle_id, name=data.name,
                    center_point=point(data.lat, data.lon),
                    radius_meters=data.radius_meters))
    vehicle.current_geofence_state = "INSIDE"
    db.commit()


@router.post("/refuels", response_model=s.RefuelOut, status_code=201, tags=["refuels"])
def create_refuel(data: s.RefuelIn, user: sec.Driver, db: DB):
    vehicle = lock_vehicle(db, Vehicle.id == data.vehicle_id,
                           Vehicle.tenant_id == user.tenant_id,
                           Vehicle.driver_id == user.id)
    refuel = Refuel(**data.model_dump(exclude={"lat", "lon"}), tenant_id=user.tenant_id, driver_id=user.id,
                    reported_at=datetime.now(timezone.utc))
    if data.lat is not None:
        refuel.reported_location = point(data.lat, data.lon)
    db.add(refuel)
    db.flush()
    fuel.audit(db, vehicle, refuel)
    db.commit()
    return refuel


@router.get("/refuels", response_model=list[s.RefuelAuditOut], tags=["refuels"])
def list_refuels(user: sec.Manager, db: DB, limit: Limit = 50, offset: Offset = 0):
    return db.scalars(select(Refuel).where(Refuel.tenant_id == user.tenant_id)
                      .order_by(Refuel.reported_at.desc())
                      .limit(limit).offset(offset)).all()


@router.get("/alerts", response_model=list[s.AlertOut], tags=["alerts"])
def alerts(user: sec.Manager, db: DB, limit: Limit = 50, offset: Offset = 0):
    geofencing.check_signal_lost(db, user.tenant_id)
    return db.scalars(select(Alert).where(Alert.tenant_id == user.tenant_id)
                      .order_by(Alert.created_at.desc())
                      .limit(limit).offset(offset)).all()


@router.get("/me", response_model=s.UserOut, tags=["auth"])
def me(user: sec.CurrentUser):
    return user


@router.get("/refuels/mine", response_model=list[s.RefuelOut], tags=["refuels"])
def my_refuels(user: sec.Driver, db: DB, limit: Limit = 100, offset: Offset = 0):
    return db.scalars(select(Refuel).where(
        Refuel.tenant_id == user.tenant_id, Refuel.driver_id == user.id)
        .order_by(Refuel.reported_at.desc()).limit(limit).offset(offset)).all()


@router.get("/summary", response_model=s.SummaryOut, tags=["dashboard"])
def summary(user: sec.Manager, db: DB,
            days: Annotated[int, Query(ge=1, le=366)] = 30):
    geofencing.check_signal_lost(db, user.tenant_id)
    since = datetime.now(timezone.utc) - timedelta(days=days)
    total, out = db.execute(select(
        func.count(),
        func.count().filter(Vehicle.current_geofence_state == "OUT_OF_BOUNDS"),
    ).where(Vehicle.tenant_id == user.tenant_id, Vehicle.active)).one()
    open_alerts = db.scalar(select(func.count()).select_from(Alert).where(
        Alert.tenant_id == user.tenant_id, ~Alert.resolved))
    cost = db.scalar(select(func.coalesce(func.sum(Refuel.reported_cost_cents), 0))
                     .where(Refuel.tenant_id == user.tenant_id,
                            Refuel.reported_at >= since))
    return s.SummaryOut(vehicles=total, out_of_bounds=out,
                        open_alerts=open_alerts, fuel_cost_cents=int(cost))


def save_vehicle(db, user, vehicle: Vehicle, data: s.VehicleExtras) -> Vehicle:
    values = data.model_dump(exclude_none=True, exclude={"driver_email", "plate"})
    for field, value in values.items():
        setattr(vehicle, field, value)
    if data.driver_email:
        vehicle.driver_id = db.scalar(select(User.id).where(
            User.tenant_id == user.tenant_id, User.role == "DRIVER", User.active,
            func.lower(User.email) == data.driver_email.strip().lower()))
        if not vehicle.driver_id:
            raise HTTPException(404, "Motorista não encontrado")
    db.add(vehicle)
    db.commit()
    return vehicle


@router.post("/vehicles", response_model=s.VehicleOut, status_code=201, tags=["vehicles"])
def create_vehicle(data: s.VehicleIn, user: sec.Manager, db: DB):
    return save_vehicle(db, user, Vehicle(tenant_id=user.tenant_id, plate=data.plate), data)


@router.patch("/vehicles/{vehicle_id}", response_model=s.VehicleOut, tags=["vehicles"])
def update_vehicle(vehicle_id: UUID, data: s.VehicleUpdate, user: sec.Manager, db: DB):
    vehicle = lock_vehicle(db, Vehicle.id == vehicle_id, Vehicle.tenant_id == user.tenant_id)
    return save_vehicle(db, user, vehicle, data)


@router.get("/history", response_model=list[s.HistoryRow], tags=["dashboard"])
def history(user: sec.Manager, db: DB, days: Annotated[int, Query(ge=1, le=90)] = 7):
    since = datetime.now(timezone.utc) - timedelta(days=days)
    logs = db.execute(select(
        TelemetryLog.recorded_at.label("at"), TelemetryLog.vehicle_id, Vehicle.plate,
        TelemetryLog.speed_kmh, TelemetryLog.fuel_level_raw_pct.label("fuel_level_pct"),
    ).join(Vehicle, Vehicle.id == TelemetryLog.vehicle_id)
        .where(Vehicle.tenant_id == user.tenant_id, TelemetryLog.recorded_at >= since)
        .order_by(TelemetryLog.recorded_at.desc()).limit(1000)).mappings()
    refuels = db.execute(select(
        Refuel.reported_at.label("at"), Refuel.vehicle_id, Vehicle.plate,
        Refuel.reported_liters.label("declared_liters"),
        Refuel.detected_liters_delta.label("detected_liters"),
        Refuel.reported_cost_cents.label("cost_cents"),
        Refuel.match_status.label("status"),
    ).join(Vehicle, Vehicle.id == Refuel.vehicle_id)
        .where(Refuel.tenant_id == user.tenant_id, Vehicle.tenant_id == user.tenant_id,
               Refuel.reported_at >= since)
        .order_by(Refuel.reported_at.desc()).limit(1000)).mappings()
    rows = [{**r, "kind": "telemetry"} for r in logs] + [{**r, "kind": "refuel"} for r in refuels]
    return sorted(rows, key=lambda r: r["at"], reverse=True)
