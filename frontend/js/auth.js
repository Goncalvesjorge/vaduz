import { api, TOKEN_KEY } from './api.js';

let user = null;

export const currentUser = () => user;

// O perfil vem de /me (o servidor é quem decide o que cada um pode fazer).
export async function loadUser() {
  if (!localStorage.getItem(TOKEN_KEY)) return null;
  user ??= await api.me();
  return user;
}

export async function login(email, password) {
  const { access_token } = await api.login(email.trim(), password);
  localStorage.setItem(TOKEN_KEY, access_token);
  user = null;
  return loadUser();
}

export function logout() {
  localStorage.removeItem(TOKEN_KEY);
  user = null;
}
