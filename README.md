# VADUZ — Telemetria Veicular & Combustível

MVP para monitoramento de frota, cerca eletrônica e auditoria de abastecimentos com backend em **FastAPI**, banco **PostgreSQL + PostGIS**, frontend **PWA** (HTML/CSS/JS puro, adaptativo para celular e desktop) e simulador de telemetria em Python.

## Estrutura do projeto

```text
api-telemetria/
├── backend/              # API FastAPI (OAuth2/JWT, RBAC DRIVER/MANAGER, PostGIS)
│   ├── app/
│   │   ├── api/          # Rotas HTTP
│   │   ├── core/         # Configuração (.env), banco e segurança
│   │   ├── models/       # Modelos SQLAlchemy espelhando o schema.sql
│   │   ├── schemas/      # Validação Pydantic
│   │   ├── services/     # Regras de cerca eletrônica e combustível
│   │   ├── main.py       # App FastAPI e CORS
│   │   └── seed.py       # Dados de demonstração (idempotente)
│   ├── .env.example
│   └── requirements.txt
├── database/
│   └── schema.sql        # Schema v2 (PostgreSQL 15+ / PostGIS)
├── frontend/             # PWA minimalista (VADUZ) para DRIVER e MANAGER
│   ├── css/styles.css
│   ├── icons/
│   ├── js/
│   ├── index.html
│   ├── manifest.json
│   └── sw.js
└── simulator/
    └── gps_simulator.py  # Simulador GPS/combustível (apenas biblioteca padrão)
```

## Como rodar localmente

### 1. Banco de dados (PostgreSQL 15+ com PostGIS)

Crie um banco vazio chamado `telemetria` e execute o schema:

```bash
psql -U postgres -d telemetria -f database/schema.sql
```

Se o banco já existia antes do cadastro por marca, aplique apenas a migração:

```bash
psql -U postgres -d telemetria -v ON_ERROR_STOP=1 -f database/003_marcas.sql
```

### 2. Backend (FastAPI)

Entre na pasta `backend/`, crie o ambiente virtual, instale as dependências e configure o `.env`:

```bash
cd backend
python -m venv .venv
# Linux/macOS:
source .venv/bin/activate
# Windows (PowerShell):
# .venv\Scripts\Activate.ps1

pip install -r requirements.txt
cp .env.example .env
```

Preencha `DATABASE_URL`, `JWT_SECRET` (mínimo 32 caracteres) e `DEVICE_KEY` (mínimo 16 caracteres) no `backend/.env`. Para gerar segredos fortes:

```bash
openssl rand -hex 32
```

Popule os dados de demonstração (uma única vez; o script é seguro se executado novamente):

```bash
python -m app.seed
```

Usuários criados pelo seed:
- Gestor: `manager@demo.com` (`MANAGER`)
- Motorista: `driver@demo.com` (`DRIVER`)
- Veículo: placa `ABC1D23`, IMEI `864201051234567`, tanque `60 L`, cerca circular `80 km` em `(-7.5756, -40.4981)`

Inicie a API (sempre a partir de `backend/`):

```bash
uvicorn app.main:app --reload
```

Documentação interativa disponível em `http://127.0.0.1:8000/docs`.

### 3. Frontend (PWA VADUZ)

Em outro terminal, sirva a pasta `frontend/` com qualquer servidor estático (ex.: Live Server do VS Code na porta `5500` ou Python na porta `5173`):

```bash
cd frontend
python -m http.server 5173
```

Acesse `http://127.0.0.1:5173`. Para testar pelo celular na mesma rede Wi-Fi, ajuste `apiUrl` em `frontend/js/config.js` e inclua a origem em `CORS_ORIGINS` no `backend/.env`.

### 4. Simulador de telemetria

Em outro terminal, dentro de `simulator/`:

```bash
# Testar sem enviar requisições HTTP
python3 gps_simulator.py --dry-run --scenario full

# Enviar pacotes reais (use o mesmo valor de DEVICE_KEY do backend/.env)
python3 gps_simulator.py --scenario full --device-key SUA_DEVICE_KEY
```

Cenários disponíveis: `full`, `normal`, `geofence_exit`, `refuel` e `drain`.

## Regras de negócio implementadas no MVP

- **Isolamento multi-tenant e RBAC:** `tenant_id` e `role` são lidos sempre do banco de dados; senhas usam Argon2 (`pwdlib`); chaves de rastreador são validadas em tempo constante (`X-Device-Key`).
- **Cerca eletrônica (padrão 80 km):** alerta `GEOFENCE_EXIT` apenas na transição `INSIDE` → `OUT_OF_BOUNDS` (cálculo geodésico via `ST_DWithin` em `geography`).
- **Perda de sinal:** alerta `SIGNAL_LOST` após 45 min sem comunicação.
- **Filtro de ruído de combustível:** consolida leitura filtrada por mediana após 3 min consecutivos com `speed_kmh = 0`.
- **Auditoria de abastecimento:** cruza `POST /refuels` com logs filtrados na janela de ±15 min (tolerância de ±10% ou ±3 L). Registros divergentes só são concluídos após o encerramento da janela.

## Segurança antes do commit

Nunca versione o arquivo `backend/.env`, a pasta `.venv/` ou `__pycache__/`. Confira com `git status` antes de executar `git add .`.
