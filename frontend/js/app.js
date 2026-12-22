// Roteamento por hash e por perfil.
import { CONFIG } from './config.js';
import { loadUser, login, logout } from './auth.js';
import { driverRoutes } from './driver.js';
import { managerRoutes } from './manager.js';
import { html } from './ui.js';

const app = document.getElementById('app');
let turn = 0; // descarta respostas de telas já abandonadas
let notice = '';

function showLogin() {
  app.innerHTML = html`<div class="login"><div class="card">
    <div><h1 class="logo">${CONFIG.appName}</h1><p class="muted">${CONFIG.subtitle}</p></div>
    <form><label>E-mail<input name="email" type="email" autocomplete="username" required></label>
      <label>Senha<input name="password" type="password" autocomplete="current-password" required></label>
      <p role="alert" id="error">${notice}</p><button class="btn primary">Entrar</button></form></div></div>`;
  const form = app.querySelector('form');
  form.onsubmit = async (event) => {
    event.preventDefault();
    const button = form.querySelector('button');
    button.disabled = true;
    try {
      await login(form.email.value, form.password.value);
      notice = '';
      history.replaceState(null, '', location.pathname);
      route();
    } catch (err) {
      button.disabled = false;
      form.querySelector('#error').textContent = err.message;
    }
  };
}

function showError(target, err) {
  target.innerHTML = html`<div class="card stack" role="alert"><p>${err.message}</p><button class="btn">Tentar de novo</button></div>`;
  target.querySelector('button').onclick = route;
}

async function route() {
  const mine = ++turn;
  let user;
  try {
    user = await loadUser();
  } catch (err) {
    if (err.status !== 401) showError(app, err);
    return;
  }
  if (mine !== turn) return;
  if (!user) return showLogin();

  const routes = user.role === 'MANAGER' ? managerRoutes : driverRoutes;
  const asked = location.hash.slice(1);
  const key = Object.hasOwn(routes, asked) ? asked : Object.keys(routes)[0];
  app.innerHTML = html`<div class="shell">
    <nav aria-label="Principal">${Object.entries(routes).map(([k, [name, , icon]]) =>
      k === key ? html`<a href="#${k}" aria-current="page">${icon}${name}</a>` : html`<a href="#${k}">${icon}${name}</a>`)}</nav>
    <div><header><div><div class="logo">${CONFIG.appName}</div><div class="muted">${user.name}</div></div>
      <button class="btn" id="logout">Sair</button></header>
      <main><p class="muted">Carregando…</p></main></div></div>`;
  app.querySelector('#logout').onclick = () => { logout(); notice = ''; showLogin(); turn++; };

  const main = app.querySelector('main');
  try {
    const screen = await routes[key][1]();
    if (mine !== turn) return;
    main.innerHTML = screen.view;
    screen.bind?.(main, route);
  } catch (err) {
    if (mine === turn && err.status !== 401) showError(main, err);
  }
}

window.addEventListener('hashchange', route);
window.addEventListener('sessao-expirada', () => {
  turn++;
  logout();
  notice = 'Sua sessão expirou. Entre novamente.';
  showLogin();
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js');
route();
