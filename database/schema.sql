-- Telemetria Veicular & Combustível v2 (PostgreSQL 15+ / PostGIS), para banco novo
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS postgis;

CREATE TYPE user_role AS ENUM ('DRIVER', 'MANAGER');
CREATE TYPE geofence_state AS ENUM ('INSIDE', 'OUT_OF_BOUNDS');
CREATE TYPE fuel_event_type AS ENUM ('REFUEL', 'DRAIN', 'CONSUMPTION');
CREATE TYPE refuel_match_status AS ENUM ('PENDING', 'MATCHED', 'DIVERGENT');
CREATE TYPE alert_type AS ENUM ('GEOFENCE_EXIT', 'FUEL_DIVERGENCE', 'POWER_CUT', 'SIGNAL_LOST');

CREATE TABLE tenants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(120) NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE users (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    name VARCHAR(120) NOT NULL,
    email VARCHAR(180) NOT NULL,
    password_hash TEXT NOT NULL,
    role user_role NOT NULL DEFAULT 'DRIVER',
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, id)  -- alvo das FKs compostas
);
CREATE UNIQUE INDEX uq_users_email ON users (lower(email));  -- usado no login

CREATE TABLE vehicles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
    driver_id UUID,
    plate VARCHAR(10) NOT NULL,
    model VARCHAR(100),
    brand VARCHAR(40),
    device_imei VARCHAR(32) UNIQUE,
    tank_capacity_liters NUMERIC(6,2) CHECK (tank_capacity_liters > 0),
    current_geofence_state geofence_state NOT NULL DEFAULT 'INSIDE',
    last_seen_at TIMESTAMPTZ,       -- hora do servidor
    last_recorded_at TIMESTAMPTZ,   -- pacote mais novo do rastreador
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (tenant_id, plate),
    UNIQUE (tenant_id, id),
    FOREIGN KEY (tenant_id, driver_id) REFERENCES users (tenant_id, id)
        ON DELETE SET NULL (driver_id)
) WITH (fillfactor = 80);  -- linha atualizada a cada pacote (favorece HOT update)
CREATE INDEX idx_vehicles_driver ON vehicles (tenant_id, driver_id);

CREATE TABLE geofences (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    vehicle_id UUID NOT NULL,
    name VARCHAR(100) NOT NULL,
    center_point GEOGRAPHY(POINT, 4326) NOT NULL,
    radius_meters NUMERIC(10,2) NOT NULL DEFAULT 80000 CHECK (radius_meters > 0),
    active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (tenant_id, vehicle_id) REFERENCES vehicles (tenant_id, id) ON DELETE CASCADE
);
CREATE UNIQUE INDEX uq_geofence_active ON geofences (vehicle_id) WHERE active;

-- A PK (vehicle_id, recorded_at) garante idempotência e serve as buscas por tempo
CREATE TABLE telemetry_logs (
    vehicle_id UUID NOT NULL REFERENCES vehicles(id) ON DELETE CASCADE,
    recorded_at TIMESTAMPTZ NOT NULL,
    received_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    location GEOGRAPHY(POINT, 4326) NOT NULL,
    speed_kmh NUMERIC(6,2) NOT NULL DEFAULT 0 CHECK (speed_kmh >= 0),
    ignition BOOLEAN NOT NULL DEFAULT FALSE,
    fuel_level_raw_pct NUMERIC(5,2) CHECK (fuel_level_raw_pct BETWEEN 0 AND 100),
    fuel_level_filtered_pct NUMERIC(5,2) CHECK (fuel_level_filtered_pct BETWEEN 0 AND 100),
    PRIMARY KEY (vehicle_id, recorded_at)
);

CREATE TABLE refuel_reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    vehicle_id UUID NOT NULL,
    driver_id UUID NOT NULL,
    reported_liters NUMERIC(6,2) NOT NULL CHECK (reported_liters > 0),
    reported_cost_cents BIGINT NOT NULL CHECK (reported_cost_cents >= 0),
    odometer_km INTEGER CHECK (odometer_km >= 0),
    reported_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    reported_location GEOGRAPHY(POINT, 4326),
    receipt_url TEXT,
    match_status refuel_match_status NOT NULL DEFAULT 'PENDING',
    detected_liters_delta NUMERIC(6,2),
    audit_notes TEXT,
    FOREIGN KEY (tenant_id, vehicle_id) REFERENCES vehicles (tenant_id, id) ON DELETE CASCADE,
    FOREIGN KEY (tenant_id, driver_id) REFERENCES users (tenant_id, id)
);
CREATE INDEX idx_refuel_tenant_time ON refuel_reports (tenant_id, reported_at DESC);
CREATE INDEX idx_refuel_pending ON refuel_reports (vehicle_id, reported_at)
    WHERE match_status = 'PENDING';

CREATE TABLE fuel_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    vehicle_id UUID NOT NULL,
    event_type fuel_event_type NOT NULL,
    liters_delta NUMERIC(6,2) NOT NULL,
    estimated_cost_cents BIGINT,
    location GEOGRAPHY(POINT, 4326),
    occurred_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (tenant_id, vehicle_id) REFERENCES vehicles (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX idx_fuel_events ON fuel_events (tenant_id, vehicle_id, occurred_at DESC);

CREATE TABLE alerts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    tenant_id UUID NOT NULL,
    vehicle_id UUID NOT NULL,
    type alert_type NOT NULL,
    message TEXT NOT NULL,
    location GEOGRAPHY(POINT, 4326),
    resolved BOOLEAN NOT NULL DEFAULT FALSE,
    resolved_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    FOREIGN KEY (tenant_id, vehicle_id) REFERENCES vehicles (tenant_id, id) ON DELETE CASCADE
);
CREATE INDEX idx_alerts_tenant_time ON alerts (tenant_id, created_at DESC);
CREATE INDEX idx_alerts_signal ON alerts (vehicle_id, created_at DESC)
    WHERE type = 'SIGNAL_LOST';
