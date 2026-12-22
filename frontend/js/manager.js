import { api } from './api.js';
import { html, money, liters, date, label, badge, table } from './ui.js';

const SILENCE_MS = 45 * 60 * 1000;
const byId = (vehicles) => Object.fromEntries(vehicles.map((v) => [v.id, v.plate]));

let days = 30;
const overview = async () => {
  const s = await api.summary(days);
  const kpi = (name, value) => html`<div class="card"><span class="muted">${name}</span><b>${value}</b></div>`;
  return {
    view: html`<h1>Visão Geral</h1>
      <label>Período do gasto<select id="days">${[7, 30, 90].map((d) => html`<option value="${d}">Últimos ${d} dias</option>`)}</select></label>
      <div class="kpis">${kpi('Veículos', s.vehicles)}${kpi('Fora da área', s.out)}
        ${kpi('Alertas em aberto', s.open)}${kpi('Gasto com combustível', money(s.cents))}</div>`,
    bind(root, reload) {
      const select = root.querySelector('#days');
      select.value = days;
      select.onchange = () => { days = Number(select.value); reload(); };
    },
  };
};

const fleet = async () => {
  const vehicles = await api.vehicles();
  return { view: html`<h1>Veículos</h1>${table(
    ['Placa', 'Modelo', 'Área', 'Última comunicação'],
    vehicles.map((v) => [v.plate, v.model, badge(v.fence),
      html`${date(v.lastSeen)} ${v.lastSeen && Date.now() - new Date(v.lastSeen) > SILENCE_MS ? badge('SIGNAL_LOST') : ''}`]),
    'Nenhum veículo cadastrado.')}` };
};

const alerts = async () => {
  const [items, vehicles] = await Promise.all([api.alerts(), api.vehicles()]);
  const plate = byId(vehicles);
  const list = (type, state) => table(
    ['Data', 'Veículo', 'Alerta', 'Detalhe', 'Situação'],
    items.filter((a) => (!type || a.type === type) && (!state || a.resolved === (state === 'done')))
      .map((a) => [date(a.at), plate[a.vehicleId] ?? 'Veículo inativo', badge(a.type), a.message,
        a.resolved ? 'Resolvido' : 'Aberto']),
    'Nenhum alerta com esses filtros.');
  return {
    view: html`<h1>Alertas</h1><div class="filters">
      <label>Tipo<select id="type"><option value="">Todos</option>
        ${['GEOFENCE_EXIT', 'FUEL_DIVERGENCE', 'SIGNAL_LOST', 'POWER_CUT'].map((t) => html`<option value="${t}">${label(t)}</option>`)}</select></label>
      <label>Situação<select id="state"><option value="">Todas</option><option value="open">Abertos</option><option value="done">Resolvidos</option></select></label>
      </div><div id="list">${list('', '')}</div>`,
    bind(root) {
      const [type, state] = root.querySelectorAll('select');
      type.onchange = state.onchange = () => { root.querySelector('#list').innerHTML = list(type.value, state.value); };
    },
  };
};

const audit = async () => {
  const [items, vehicles] = await Promise.all([api.refuels(), api.vehicles()]);
  const plate = byId(vehicles);
  return { view: html`<h1>Auditoria de Combustível</h1>
    <p class="muted">Compara o que o motorista informou com o que o rastreador detectou.</p>${table(
    ['Data', 'Veículo', 'Informado', 'Detectado', 'Diferença', 'Valor', 'Situação'],
    items.map((r) => [date(r.at), plate[r.vehicleId] ?? 'Veículo inativo', liters(r.liters), liters(r.detected),
      r.detected == null ? 'Sem leitura' : liters(r.detected - r.liters), money(r.cents), badge(r.status)]),
    'Nenhum abastecimento registrado ainda.')}` };
};

export const managerRoutes = {
  visao: ['Visão Geral', overview],
  veiculos: ['Veículos', fleet],
  alertas: ['Alertas', alerts],
  auditoria: ['Auditoria', audit],
};
