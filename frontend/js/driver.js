import { api } from './api.js';
import { html, money, liters, date, badge, empty, table } from './ui.js';
import { brandLogo, bindLogos, plateText } from './vehicles.js';
import { manual } from './manual.js';

const home = async () => {
  const vehicles = await api.vehicles();
  return { view: html`<h1>Meu Veículo</h1>
    ${vehicles.length ? vehicles.map((v) => html`<section class="card stack">
      <div class="row">${brandLogo(v.brand)}<h2>${plateText(v.plate)}</h2><span class="muted">${v.model}</span></div>
      <p class="muted">Última comunicação: ${date(v.lastSeen)}</p>
      <a class="btn primary" href="#abastecer">Registrar abastecimento</a></section>`)
    : empty('Nenhum veículo vinculado a você. Peça ao gestor para fazer o vínculo.')}`, bind: bindLogos };
};

// "1.234,56" ou "1234.56" -> número
function parseNumber(text) {
  let t = text.trim().replace(/[R$\s]/g, '');
  if (t.includes(',')) t = t.replace(/\./g, '').replace(',', '.');
  else if (/^\d{1,3}(\.\d{3})+$/.test(t)) t = t.replace(/\./g, '');
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : NaN;
}

const refuelForm = async () => {
  const vehicles = await api.vehicles();
  if (!vehicles.length) return { view: empty('Você precisa de um veículo vinculado para registrar.') };
  return {
    view: html`<h1>Registrar abastecimento</h1>
      <form class="card">
        <label>Veículo<select name="vehicle">${vehicles.map((v) => html`<option value="${v.id}">${v.plate} (${v.model})</option>`)}</select></label>
        <label>Quantidade abastecida (litros)<input name="liters" inputmode="decimal" required placeholder="42,5"></label>
        <label>Valor total pago (R$)<input name="total" inputmode="decimal" required placeholder="265,90"></label>
        <label>Quilometragem atual (km)<input name="km" inputmode="numeric" pattern="[0-9]{1,7}" required></label>
        <button type="button" class="btn" id="locate">Usar minha localização atual</button>
        <p class="muted" id="place">Localização opcional.</p>
        <p class="note">Após enviado, este registro não poderá ser alterado ou excluído.</p>
        <p role="alert" id="error"></p>
        <button class="btn primary">Enviar registro</button>
      </form>`,
    bind(root) {
      const form = root.querySelector('form');
      const say = (id, text) => { root.querySelector(id).textContent = text; };
      let position = null;
      root.querySelector('#locate').onclick = () => {
        if (!navigator.geolocation) return say('#place', 'Este aparelho não informa a localização. Você pode enviar sem ela.');
        say('#place', 'Buscando localização…');
        navigator.geolocation.getCurrentPosition(
          ({ coords }) => { position = { lat: coords.latitude, lon: coords.longitude }; say('#place', 'Localização adicionada.'); },
          () => say('#place', 'Não foi possível obter a localização. Você pode enviar sem ela.'),
          { timeout: 10000 });
      };
      form.onsubmit = async (event) => {
        event.preventDefault();
        const f = new FormData(form);
        const volume = Math.round(parseNumber(f.get('liters')) * 100) / 100;
        const cents = Math.round(parseNumber(f.get('total')) * 100);
        if (!(volume >= 0.1 && volume <= 2000)) return say('#error', 'Informe os litros entre 0,1 e 2.000.');
        if (!Number.isInteger(cents) || cents < 0) return say('#error', 'Informe o valor pago, por exemplo 265,90.');
        const button = form.querySelector('.primary');
        button.disabled = true;
        say('#error', '');
        try {
          await api.createRefuel({ vehicleId: f.get('vehicle'), liters: volume, cents, km: Number(f.get('km')), position });
          location.hash = 'lancamentos';
        } catch (err) {
          button.disabled = false;
          say('#error', err.status === 0 ? 'Sem resposta. Confira em Lançamentos antes de enviar de novo.' : err.message);
        }
      };
    },
  };
};

const history = async () => {
  const [items, vehicles] = await Promise.all([api.myRefuels(), api.vehicles()]);
  const plate = Object.fromEntries(vehicles.map((v) => [v.id, v.plate]));
  return { view: html`<h1>Meus Lançamentos</h1>${table(
    ['Data', 'Veículo', 'Litros', 'Valor', 'Odômetro', 'Situação'],
    items.map((r) => [date(r.at), plate[r.vehicleId] ?? 'Veículo anterior', liters(r.liters), money(r.cents),
      r.km == null ? 'Não informado' : `${r.km.toLocaleString('pt-BR')} km`, badge(r.status)]),
    'Você ainda não enviou abastecimentos. Use "Abastecer" para o primeiro.')}` };
};

export const driverRoutes = {
  inicio: ['Início', home],
  abastecer: ['Abastecer', refuelForm],
  lancamentos: ['Lançamentos', history],
  manual,
};
