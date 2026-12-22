// Utilidades de tela. html`` escapa todo valor interpolado (proteção contra XSS).
class Safe { constructor(s) { this.s = s; } toString() { return this.s; } }
const escape = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const render = (v) => Array.isArray(v) ? v.map(render).join('') : v instanceof Safe ? v.s : escape(v);
export const html = (parts, ...values) =>
  new Safe(parts.reduce((out, p, i) => out + p + (i < values.length ? render(values[i]) : ''), ''));

export const money = (cents) => (cents / 100).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
export const liters = (v) => v == null ? 'Sem leitura' : `${v.toLocaleString('pt-BR', { maximumFractionDigits: 2 })} L`;
export const date = (v) => v ? new Date(v).toLocaleString('pt-BR', { dateStyle: 'short', timeStyle: 'short' }) : 'Nunca';

const LABELS = {
  INSIDE: ['Dentro da área', 'ok'], OUT_OF_BOUNDS: ['Fora da área', 'bad'],
  MATCHED: ['Conferido', 'ok'], PENDING: ['Aguardando sinal', 'wait'], DIVERGENT: ['Divergente', 'bad'],
  GEOFENCE_EXIT: ['Saída da área permitida', 'bad'], FUEL_DIVERGENCE: ['Divergência de combustível', 'bad'],
  SIGNAL_LOST: ['Sem comunicação', 'bad'], POWER_CUT: ['Alimentação cortada', 'bad'],
};
export const label = (key) => LABELS[key]?.[0] ?? 'Não identificado';
export const badge = (key) => html`<span class="badge ${LABELS[key]?.[1] ?? ''}">${label(key)}</span>`;
export const empty = (text) => html`<div class="card muted">${text}</div>`;

export const table = (heads, rows, emptyText) => rows.length ? html`
  <table><thead><tr>${heads.map((h) => html`<th>${h}</th>`)}</tr></thead>
  <tbody>${rows.map((cells) => html`<tr>${cells.map((c, i) => html`<td data-label="${heads[i]}">${c}</td>`)}</tr>`)}</tbody></table>`
  : empty(emptyText);
