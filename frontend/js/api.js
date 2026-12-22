// Único lugar que conhece URLs e nomes de campos da API.
import { CONFIG } from './config.js';

const URLS = {
  token: '/token', me: '/me', vehicles: '/vehicles?limit=200', refuels: '/refuels',
  myRefuels: '/refuels/mine', alerts: '/alerts?limit=200', summary: '/summary', history: '/history', fleet: '/vehicles',
};
export const TOKEN_KEY = 'vaduz_token';

export class ApiError extends Error {
  constructor(message, status) { super(message); this.status = status; }
}

async function request(path, { method = 'GET', body, form } = {}) {
  const headers = {};
  const token = localStorage.getItem(TOKEN_KEY);
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body) headers['Content-Type'] = 'application/json';

  let res;
  const abort = new AbortController();
  const timer = setTimeout(() => abort.abort(), CONFIG.timeoutMs);
  try {
    res = await fetch(CONFIG.apiUrl + path, {
      method, headers, signal: abort.signal,
      body: form ? new URLSearchParams(form) : body && JSON.stringify(body),
    });
  } catch {
    throw new ApiError('Sem conexão com o servidor. Verifique a internet e tente de novo.', 0);
  } finally {
    clearTimeout(timer);
  }

  if (res.status === 401 && !form) {
    window.dispatchEvent(new Event('sessao-expirada'));
    throw new ApiError('Sua sessão expirou. Entre novamente.', 401);
  }
  if (!res.ok) {
    const messages = {
      401: 'E-mail ou senha inválidos.', 403: 'Você não tem acesso a esta área.',
      404: 'Registro não encontrado. Confira os dados (e o e-mail do motorista).', 409: 'Placa ou rastreador já cadastrado.', 422: 'Confira os dados preenchidos.',
    };
    throw new ApiError(messages[res.status] || 'O servidor não conseguiu responder. Tente de novo.', res.status);
  }
  return res.json();
}

const vehicle = (v) => ({
  id: v.id, plate: v.plate, model: v.model || 'Modelo não informado',
  brand: v.brand, tank: v.tank_capacity_liters, tracker: v.has_tracker, fence: v.current_geofence_state, lastSeen: v.last_seen_at,
});
const refuel = (r) => ({
  id: r.id, vehicleId: r.vehicle_id, liters: r.reported_liters, cents: r.reported_cost_cents,
  km: r.odometer_km, at: r.reported_at, status: r.match_status, detected: r.detected_liters_delta,
});
const alert = (a) => ({
  id: a.id, vehicleId: a.vehicle_id, type: a.type, message: a.message,
  resolved: a.resolved, at: a.created_at,
});

export const api = {
  login: (email, password) => request(URLS.token, { method: 'POST', form: { username: email, password } }),
  me: () => request(URLS.me),
  vehicles: async () => (await request(URLS.vehicles)).map(vehicle),
  myRefuels: async () => (await request(URLS.myRefuels)).map(refuel),
  refuels: async () => (await request(`${URLS.refuels}?limit=200`)).map(refuel),
  alerts: async () => (await request(URLS.alerts)).map(alert),
  summary: async (days) => {
    const s = await request(`${URLS.summary}?days=${days}`);
    return { vehicles: s.vehicles, out: s.out_of_bounds, open: s.open_alerts, cents: s.fuel_cost_cents };
  },
  history: async (days) => (await request(`${URLS.history}?days=${days}`)).map((r) => ({
    at: r.at, plate: r.plate, kind: r.kind, speed: r.speed_kmh, level: r.fuel_level_pct,
    declared: r.declared_liters, detected: r.detected_liters, cents: r.cost_cents, status: r.status,
  })),
  saveVehicle: (id, d) => request(id ? `${URLS.fleet}/${id}` : URLS.fleet, { method: id ? 'PATCH' : 'POST', body: d }),
  createRefuel: (d) => request(URLS.refuels, { method: 'POST', body: {
    vehicle_id: d.vehicleId, reported_liters: d.liters, reported_cost_cents: d.cents,
    odometer_km: d.km, ...(d.position && { lat: d.position.lat, lon: d.position.lon }),
  } }),
};
