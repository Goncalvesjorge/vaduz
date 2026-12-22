from sqlalchemy import select

from ..models import Alert, TelemetryLog, Vehicle


def logs_of(vehicle: Vehicle) -> tuple:
    """telemetry_logs não tem tenant_id: o isolamento passa por vehicles."""
    return (TelemetryLog.vehicle_id == vehicle.id,
            TelemetryLog.vehicle_id.in_(
                select(Vehicle.id).where(Vehicle.tenant_id == vehicle.tenant_id)))


def alert(vehicle: Vehicle, kind: str, message: str) -> Alert:
    return Alert(tenant_id=vehicle.tenant_id, vehicle_id=vehicle.id,
                 type=kind, message=message)
