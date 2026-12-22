import { api } from './api.js';
import { html, date, badge, empty } from './ui.js';

const ICONS = 'https://cdn.jsdelivr.net/npm/simple-icons@15.22.0/icons/';
// null = sem ícone na biblioteca: mostra as iniciais
const BRANDS = {
  Volkswagen: 'volkswagen', Chevrolet: 'chevrolet', Fiat: 'fiat', Toyota: 'toyota', Hyundai: 'hyundai',
  Honda: 'honda', Ford: 'ford', Renault: 'renault', Nissan: 'nissan', Jeep: 'jeep', Peugeot: 'peugeot',
  'Citroën': 'citroen', Mitsubishi: 'mitsubishi', 'Caoa Chery': null, BYD: null, GWM: null, Kia: 'kia',
  'Mercedes-Benz': null, BMW: 'bmw', Audi: 'audi', Volvo: 'volvo', Scania: 'scania',
  'Volvo Trucks': 'volvo', Iveco: 'iveco', DAF: 'daf', MAN: 'man', 'Land Rover': 'landrover',
};

export const plateText = (p) => `${p.slice(0, 3)}-${p.slice(3)}`;

export function brandLogo(brand) {
  const name = brand || 'Marca não informada';
  const initials = brand ? brand.split(/[ -]/).map((w) => w[0]).join('').slice(0, 3).toUpperCase() : '?';
  return html`<button type="button" class="logo-brand" aria-label="${name}" data-tip="${name}">
    <span>${initials}</span>${BRANDS[brand] ? html`<img src="${ICONS}${BRANDS[brand]}.svg" alt="" hidden>` : ''}</button>`;
}

// Iniciais ficam visíveis até a imagem carregar; toque abre a dica no celular.
export function bindLogos(root) {
  root.querySelectorAll('.logo-brand').forEach((button) => {
    const img = button.querySelector('img');
    if (img) {
      const show = () => { img.hidden = false; button.querySelector('span').hidden = true; };
      if (img.complete && img.naturalWidth) show(); else img.onload = show;
    }
    button.onclick = () => button.classList.toggle('open');
    button.onblur = () => button.classList.remove('open');
  });
}

const formView = (v) => html`<form>
  <h2>${v ? `Editar ${plateText(v.plate)}` : 'Cadastrar Veículo'}</h2>
  ${v ? '' : html`<label>Placa<input name="plate" required maxlength="8" placeholder="ABC-1D23" autocapitalize="characters"></label>`}
  <label>Marca<select name="brand" required><option value="">Selecione</option>${Object.keys(BRANDS).map((b) => html`<option>${b}</option>`)}</select></label>
  <label>Modelo<input name="model" required maxlength="100" placeholder="Onix, Strada, FH 540"></label>
  <details><summary>Rastreador e motorista (opcional)</summary><div class="stack">
    <label>IMEI do rastreador (15 dígitos)<input name="device_imei" inputmode="numeric" pattern="[0-9]{15}"></label>
    <label>Capacidade do tanque (litros)<input name="tank_capacity_liters" type="number" min="1" max="2000" step="0.1"></label>
    <label>E-mail do motorista<input name="driver_email" type="email"></label>
    ${v ? html`<p class="muted">Campos vazios mantêm o valor atual.</p>` : ''}</div></details>
  <p role="alert"></p>
  <div class="row"><button type="button" class="btn" data-close>Cancelar</button><button class="btn primary">Salvar</button></div>
</form>`;

export const fleet = async () => {
  const vehicles = await api.vehicles();
  return {
    view: html`<div class="row"><h1>Veículos</h1><button class="btn primary" id="new">Cadastrar Veículo</button></div>
      ${vehicles.length ? html`<div class="grid">${vehicles.map((v) => html`<section class="card stack">
        <div class="row">${brandLogo(v.brand)}${badge(v.fence)}</div>
        <div><h2>${plateText(v.plate)}</h2><p class="muted">${v.model}</p></div>
        <p class="muted">Última comunicação: ${date(v.lastSeen)}<br>Tanque: ${v.tank ? `${v.tank} L` : 'não informado'}<br>
          ${v.tracker ? 'Rastreador vinculado' : 'Sem rastreador'}</p>
        <button class="btn" data-edit="${v.id}">Editar</button></section>`)}</div>`
      : empty('Nenhum veículo cadastrado. Use "Cadastrar Veículo".')}
      <dialog></dialog>`,
    bind(root, reload) {
      bindLogos(root);
      const dialog = root.querySelector('dialog');
      const open = (v) => {
        dialog.innerHTML = formView(v);
        const form = dialog.querySelector('form');
        if (v) { form.brand.value = v.brand || ''; form.model.value = v.brand ? v.model : ''; }
        if (form.plate) form.plate.oninput = () => {
          const raw = form.plate.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 7);
          form.plate.value = raw.length > 3 ? plateText(raw) : raw;
        };
        dialog.querySelector('[data-close]').onclick = () => dialog.close();
        form.onsubmit = async (event) => {
          event.preventDefault();
          const data = Object.fromEntries([...new FormData(form)].filter(([, value]) => value.trim()));
          if (data.plate) data.plate = data.plate.replace('-', '');
          if (data.tank_capacity_liters) data.tank_capacity_liters = Number(data.tank_capacity_liters);
          const button = form.querySelector('.primary');
          button.disabled = true;
          try {
            await api.saveVehicle(v?.id, data);
            dialog.close();
            reload();
          } catch (err) {
            button.disabled = false;
            form.querySelector('[role=alert]').textContent = err.message;
          }
        };
        dialog.showModal();
      };
      root.querySelector('#new').onclick = () => open();
      root.querySelectorAll('[data-edit]').forEach((b) => { b.onclick = () => open(vehicles.find((v) => v.id === b.dataset.edit)); });
    },
  };
};
