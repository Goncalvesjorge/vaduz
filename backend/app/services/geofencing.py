from datetime import datetime, timedelta, timezone

from sqlalchemy import Float, cast, func, select
from sqlalchemy.orm import Session

from ..core.config import settings
from ..models import Alert, Geofence, Vehicle
from .common import alert


def check_exit(db: Session, vehicle: Vehicle, position) -> None:
    """Alerta só na transição INSIDE -> OUT_OF_BOUNDS."""
    # Força conversão explícita para geography (evita erro geometry vs geography no PostGIS)
    geog_position = func.ST_GeogFromText(position.data)
    # None = veículo sem cerca ativa
    inside = db.scalar(select(func.ST_DWithin(
        Geofence.center_point, geog_position,
        cast(Geofence.radius_meters, Float)))
        .where(Geofence.tenant_id == vehicle.tenant_id,
               Geofence.vehicle_id == vehicle.id, Geofence.active))
    if inside is None:
        return
    state = "INSIDE" if inside else "OUT_OF_BOUNDS"
    if state == "OUT_OF_BOUNDS" and vehicle.current_geofence_state == "INSIDE":
        db.add(alert(vehicle, "GEOFENCE_EXIT",
                     f"Veículo {vehicle.plate} saiu da cerca"))
    vehicle.current_geofence_state = state


def check_signal_lost(db: Session, tenant_id) -> None:
    """Avaliação sob demanda (sem worker): um alerta por período de silêncio."""
    limit = datetime.now(timezone.utc) - timedelta(minutes=settings.signal_lost_minutes)
    silent = db.scalars(select(Vehicle).where(
        Vehicle.tenant_id == tenant_id, Vehicle.active, Vehicle.last_seen_at < limit,
        ~select(Alert.id).where(
            Alert.tenant_id == tenant_id, Alert.vehicle_id == Vehicle.id,
            Alert.type == "SIGNAL_LOST",
            Alert.created_at > Vehicle.last_seen_at).exists(),
    ).with_for_update(skip_locked=True)).all()
    for vehicle in silent:
        db.add(alert(vehicle, "SIGNAL_LOST",
                     f"Veículo {vehicle.plate} sem sinal há mais de "
                     f"{settings.signal_lost_minutes} min"))
    db.commit()
