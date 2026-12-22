from datetime import timedelta
from statistics import median

from sqlalchemy import select
from sqlalchemy.orm import Session

from ..core.config import settings
from ..models import FuelEvent, Refuel, TelemetryLog, Vehicle
from .common import alert, logs_of


def consolidate(db: Session, vehicle: Vehicle, log: TelemetryLog) -> None:
    """Consolida o nível após N minutos parado, sem buracos grandes entre pacotes."""
    if log.speed_kmh != 0:
        return
    stop = timedelta(minutes=settings.stop_minutes)
    rows = db.execute(select(TelemetryLog.recorded_at, TelemetryLog.speed_kmh,
                             TelemetryLog.fuel_level_raw_pct).where(
        *logs_of(vehicle), TelemetryLog.recorded_at <= log.recorded_at,
        TelemetryLog.recorded_at >= log.recorded_at - stop * 3,
    ).order_by(TelemetryLog.recorded_at.desc())).all()
    last, recent = log.recorded_at, []
    for row in rows:
        if (row.speed_kmh != 0 or
                (last - row.recorded_at).total_seconds() > settings.stop_max_gap_seconds):
            return
        last = row.recorded_at
        if row.fuel_level_raw_pct is not None:
            recent.append(row.fuel_level_raw_pct)
        if log.recorded_at - last >= stop and recent:
            # mediana das leituras mais novas, para descartar picos
            log.fuel_level_filtered_pct = round(median(recent[:5]), 2)
            return


def audit(db: Session, vehicle: Vehicle, refuel: Refuel) -> None:
    if vehicle.tank_capacity_liters is None:
        return  # sem capacidade do tanque não há como converter % em litros
    window = timedelta(minutes=settings.audit_window_minutes)
    levels = db.scalars(select(TelemetryLog.fuel_level_filtered_pct).where(
        *logs_of(vehicle), TelemetryLog.fuel_level_filtered_pct.is_not(None),
        TelemetryLog.recorded_at.between(refuel.reported_at - window,
                                         refuel.reported_at + window),
    ).order_by(TelemetryLog.recorded_at)).all()
    if len(levels) < 2:
        return  # segue PENDING
    low, rise = levels[0], 0.0
    for level in levels:
        low = min(low, level)
        rise = max(rise, level - low)
    measured = round(rise / 100 * vehicle.tank_capacity_liters, 2)
    matched = abs(measured - refuel.reported_liters) <= max(
        refuel.reported_liters * 0.10, 3.0)
    # DIVERGENT só com a janela encerrada, para não julgar dados incompletos
    closed = db.scalar(select(TelemetryLog.recorded_at).where(
        *logs_of(vehicle),
        TelemetryLog.recorded_at >= refuel.reported_at + window).limit(1))
    if not matched and not closed:
        return
    refuel.detected_liters_delta = measured
    refuel.match_status = "MATCHED" if matched else "DIVERGENT"
    refuel.audit_notes = (f"Informado {refuel.reported_liters:.2f} L, "
                          f"medido {measured:.2f} L")
    if measured > 0:
        db.add(FuelEvent(tenant_id=vehicle.tenant_id, vehicle_id=vehicle.id,
                         event_type="REFUEL", liters_delta=measured,
                         occurred_at=refuel.reported_at))
    if not matched:
        db.add(alert(vehicle, "FUEL_DIVERGENCE",
                     f"Veículo {vehicle.plate}: {refuel.audit_notes}"))


def audit_pending(db: Session, vehicle: Vehicle, recorded_at) -> None:
    """Só abastecimentos que este pacote ainda pode afetar."""
    for refuel in db.scalars(select(Refuel).where(
            Refuel.tenant_id == vehicle.tenant_id, Refuel.vehicle_id == vehicle.id,
            Refuel.match_status == "PENDING",
            Refuel.reported_at.between(
                recorded_at - timedelta(hours=settings.audit_horizon_hours),
                recorded_at + timedelta(minutes=settings.audit_window_minutes)),
            )).all():
        audit(db, vehicle, refuel)
