// Central place for all calls to the Datanova backend.
// Keeps components free of fetch() boilerplate.

const API_BASE = 'http://localhost:5000/api';
const TOKEN_KEY = 'datanova_token';

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
}

export function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

async function request(path, options = {}) {
  const token = getToken();
  const res = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(options.headers || {}),
    },
  });

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    // Server sends { message: '...' } on errors — surface that to the UI
    throw new Error(data.message || 'Something went wrong. Please try again.');
  }
  return data;
}

export const authApi = {
  signup: ({ name, email, password, role, accountType }) =>
    request('/auth/signup', { method: 'POST', body: JSON.stringify({ name, email, password, role, accountType }) }),

  login: ({ email, password }) =>
    request('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) }),

  demo: ({ role }) =>
    request('/auth/demo', { method: 'POST', body: JSON.stringify({ role }) }),

  me: () => request('/auth/me', { method: 'GET' }),
};

export const teamsApi = {
  list: () => request('/teams', { method: 'GET' }),

  members: (teamId) => request(`/teams/${teamId}/members`, { method: 'GET' }),

  create: ({ name, description, leaderId }) =>
    request('/teams', { method: 'POST', body: JSON.stringify({ name, description, leaderId }) }),

  update: (teamId, { name, description, leaderId }) =>
    request(`/teams/${teamId}`, { method: 'PUT', body: JSON.stringify({ name, description, leaderId }) }),

  remove: (teamId) => request(`/teams/${teamId}`, { method: 'DELETE' }),
};

export const datasetsApi = {
  // Only call this once cleaning is finished — the backend rejects the
  // save until cleaningStatus.ready === 'done'. Only the cleaned `data`
  // is sent; the raw upload never leaves the browser.
  create: ({ fileName, columns, data, dtypes, targetColumn, before, cleaningStatus, cleaningDetails }) =>
    request('/datasets', { method: 'POST', body: JSON.stringify({ fileName, columns, data, dtypes, targetColumn, before, cleaningStatus, cleaningDetails }) }),

  list: () => request('/datasets', { method: 'GET' }),

  get: (id) => request(`/datasets/${id}`, { method: 'GET' }),

  update: (id, fields) => request(`/datasets/${id}`, { method: 'PUT', body: JSON.stringify(fields) }),

  submitCertification: (id) => request(`/datasets/${id}/certification`, { method: 'PUT' }),

  remove: (id) => request(`/datasets/${id}`, { method: 'DELETE' }),
};

export const usersApi = {
  list: () => request('/users', { method: 'GET' }),

  update: (userId, { role, teamId, roleTitle, accountType }) =>
    request(`/users/${userId}`, { method: 'PUT', body: JSON.stringify({ role, teamId, roleTitle, accountType }) }),

  remove: (userId) => request(`/users/${userId}`, { method: 'DELETE' }),
};