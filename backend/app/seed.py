"""Dados de demonstração: python -m app.seed"""
import os
from getpass import getpass

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from .core.db import engine
from .core.security import hasher
from .models import Geofence, Tenant, User, Vehicle

DEMO_IMEI = "864201051234567"

with Session(engine) as db:
    existing = db.scalar(
        select(Vehicle).where(Vehicle.device_imei == DEMO_IMEI)
    ) or db.scalar(
        select(User).where(func.lower(User.email) == "manager@demo.com")
    )
    if existing:
        print("Dados de demonstração já existem. Nenhuma alteração feita.")
    else:
        password = os.getenv("SEED_PASSWORD") or getpass("Senha dos usuários demo: ")
        tenant = Tenant(name="Demo")
        db.add(tenant)
        db.flush()
        manager, driver = (
            User(tenant_id=tenant.id, name=r, email=f"{r.lower()}@demo.com", role=r,
                 password_hash=hasher.hash(password)) for r in ("MANAGER", "DRIVER"))
        db.add_all([manager, driver])
        db.flush()
        vehicle = Vehicle(tenant_id=tenant.id, driver_id=driver.id, plate="ABC1D23",
                          device_imei=DEMO_IMEI, tank_capacity_liters=60)
        db.add(vehicle)
        db.flush()
        db.add(Geofence(tenant_id=tenant.id, vehicle_id=vehicle.id, name="Base",
                        center_point="SRID=4326;POINT(-40.4981 -7.5756)"))
        db.commit()
        print("Seed concluído: manager@demo.com, driver@demo.com, veículo ABC1D23 "
              f"(IMEI {DEMO_IMEI}).")
