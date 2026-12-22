-- Para bancos já criados com o schema v2
BEGIN;
ALTER TABLE vehicles ADD COLUMN IF NOT EXISTS brand VARCHAR(40);
ALTER TABLE vehicles ALTER COLUMN device_imei DROP NOT NULL;
ALTER TABLE vehicles ALTER COLUMN tank_capacity_liters DROP NOT NULL;
COMMIT;
