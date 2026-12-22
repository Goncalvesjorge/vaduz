import { api } from './api.js';
import { html, label, table } from './ui.js';
import { plateText } from './vehicles.js';

const HEADS = ['Data/hora', 'Placa', 'Tipo', 'Velocidade (km/h)', 'Combustível (%)', 'Litros declarados', 'Variação detectada (L)', 'Valor (R$)', 'Situação'];
const num = (v, digits = 2) => v == null ? '' : v.toLocaleString('pt-BR', { maximumFractionDigits: digits, useGrouping: false });
const cells = (r) => [
  new Date(r.at).toLocaleString('pt-BR').replace(',', ''), plateText(r.plate),
  r.kind === 'refuel' ? 'Abastecimento' : 'Leitura', num(r.speed), num(r.level), num(r.declared), num(r.detected),
  r.cents == null ? '' : (r.cents / 100).toFixed(2).replace('.', ','), r.status ? label(r.status) : '',
];
// Impede que um texto seja interpretado como fórmula pela planilha
const safe = (s) => (/^[=+@\t\r-]/.test(s) ? `'${s}` : s);
const toTSV = (rows) => [HEADS, ...rows].map((r) => r.map((c) => safe(c).replace(/[\t\r\n]+/g, ' ')).join('\t')).join('\n');
const toCSV = (rows) => '\uFEFF' + [HEADS, ...rows].map((r) => r.map((c) => `"${safe(c).replace(/"/g, '""')}"`).join(';')).join('\r\n');

async function copy(text) {
  if (navigator.clipboard && window.isSecureContext) return navigator.clipboard.writeText(text);
  const area = Object.assign(document.createElement('textarea'), { value: text });
  document.body.append(area);
  area.select();
  const ok = document.execCommand('copy');
  area.remove();
  if (!ok) throw new Error('copy');
}

let days = 7;
export const historyScreen = async () => {
  const rows = await api.history(days);
  const plates = [...new Set(rows.map((r) => plateText(r.plate)))].sort();
  return {
    view: html`<div class="row"><h1>Histórico</h1><div class="actions">
        <button class="btn" id="copy">Copiar tabela</button><button class="btn primary" id="csv">Baixar Excel (.csv)</button></div></div>
      <div class="filters">
        <label>Buscar<input id="search" type="search" placeholder="Placa, data, tipo…"></label>
        <label>Veículo<select id="plate"><option value="">Todos</option>${plates.map((p) => html`<option>${p}</option>`)}</select></label>
        <label>Situação<select id="status"><option value="">Todas</option>${['MATCHED', 'DIVERGENT', 'PENDING'].map((s) => html`<option>${label(s)}</option>`)}</select></label>
        <label>Período<select id="days">${[1, 7, 30, 90].map((d) => html`<option value="${d}">${d === 1 ? 'Últimas 24 horas' : `Últimos ${d} dias`}</option>`)}</select></label>
      </div>
      <p class="muted" id="count"></p><div id="list" class="scroll"></div>`,
    bind(root, reload) {
      const el = (id) => root.querySelector(`#${id}`);
      const all = rows.map(cells);
      let shown = all;
      const draw = () => {
        const q = el('search').value.toLowerCase();
        const plate = el('plate').value;
        const status = el('status').value;
        shown = all.filter((r) => (!plate || r[1] === plate) && (!status || r[8] === status) && r.join(' ').toLowerCase().includes(q));
        el('list').innerHTML = table(HEADS, shown.map((r) => r.map((c) => c || '–')), 'Nenhum registro com esses filtros.');
        const cut = rows.filter((r) => r.kind === 'telemetry').length >= 1000;
        el('count').textContent = `${shown.length} registros${cut ? ' (apenas as 1.000 leituras mais recentes do período)' : ''}`;
      };
      ['search', 'plate', 'status'].forEach((id) => { el(id).oninput = draw; });
      el('days').value = days;
      el('days').onchange = () => { days = Number(el('days').value); reload(); };
      el('copy').onclick = async () => {
        try { await copy(toTSV(shown)); el('copy').textContent = 'Copiado!'; }
        catch { el('copy').textContent = 'Não foi possível copiar'; }
        setTimeout(() => { el('copy').textContent = 'Copiar tabela'; }, 2000);
      };
      el('csv').onclick = () => {
        const url = URL.createObjectURL(new Blob([toCSV(shown)], { type: 'text/csv;charset=utf-8' }));
        Object.assign(document.createElement('a'), { href: url, download: `vaduz-historico-${new Date().toISOString().slice(0, 10)}.csv` }).click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      };
      draw();
    },
  };
};
