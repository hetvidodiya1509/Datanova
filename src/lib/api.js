// Central place for all calls to the Datanova backend.

const API_BASE = 'http://localhost:5000/api';
const TOKEN_KEY = 'datanova_token';

let unauthorizedHandler = null;

export function setUnauthorizedHandler(fn) {
  unauthorizedHandler = fn;
}

// Per-tab sessionStorage keeps separate tabs (e.g. Admin in one tab, Analyst in another)
// from overwriting each other's JWT while still surviving page refreshes in the same tab.
export function getToken() {
  return sessionStorage.getItem(TOKEN_KEY);
}

export function setToken(token) {
  if (token) {
    sessionStorage.setItem(TOKEN_KEY, token);
    localStorage.removeItem(TOKEN_KEY);
  }
}

export function clearToken() {
  sessionStorage.removeItem(TOKEN_KEY);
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
    const isPublicAuth = path.startsWith('/auth/login') || path.startsWith('/auth/signup') || path.startsWith('/auth/demo');
    if (res.status === 401 && !isPublicAuth && token && unauthorizedHandler) {
      unauthorizedHandler(data.message || 'Session expired. Please sign in again.');
    }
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

  addMember: (teamId, userId) =>
    request(`/teams/${teamId}/members`, { method: 'POST', body: JSON.stringify({ userId }) }),

  removeMember: (teamId, userId) =>
    request(`/teams/${teamId}/members/${userId}`, { method: 'DELETE' }),

  remove: (teamId) => request(`/teams/${teamId}`, { method: 'DELETE' }),
};

export const datasetsApi = {
  create: ({ fileName, columns, data, dtypes, targetColumn, before, cleaningStatus, cleaningDetails, preScaleData, preScaleColumns }) =>
    request('/datasets', { method: 'POST', body: JSON.stringify({ fileName, columns, data, dtypes, targetColumn, before, cleaningStatus, cleaningDetails, preScaleData, preScaleColumns }) }),

  list: () => request('/datasets', { method: 'GET' }),

  get: (id) => request(`/datasets/${id}`, { method: 'GET' }),

  update: (id, fields) => request(`/datasets/${id}`, { method: 'PUT', body: JSON.stringify(fields) }),

  submitCertification: (id) => request(`/datasets/${id}/certification`, { method: 'PUT' }),

  remove: (id) => request(`/datasets/${id}`, { method: 'DELETE' }),

  // Admin certification queue
  certificationQueue: () => request('/datasets/certification/queue', { method: 'GET' }),

  certificationDecision: (id, { status, note, reason }) =>
    request(`/datasets/${id}/certification/decision`, { method: 'PUT', body: JSON.stringify({ status, note, reason }) }),
};

export const analysisRequestsApi = {
  create: (payload) =>
    request('/analysis-requests', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),

  mine: () => request('/analysis-requests/mine', { method: 'GET' }),

  complete: (id) => request(`/analysis-requests/${id}/complete`, { method: 'PUT' }),

  // Admin queue
  queue: () => request('/analysis-requests', { method: 'GET' }),

  decision: (id, { status, note, reason }) =>
    request(`/analysis-requests/${id}/decision`, { method: 'PUT', body: JSON.stringify({ status, note, reason }) }),

  setNotes: (id, { priority, reviewNotes }) =>
    request(`/analysis-requests/${id}/notes`, { method: 'PUT', body: JSON.stringify({ priority, reviewNotes }) }),
};

export const reportsApi = {
  save: (payload) =>
    request('/reports', { method: 'POST', body: JSON.stringify(payload) }),

  list: (type) => request(type ? `/reports?type=${encodeURIComponent(type)}` : '/reports', { method: 'GET' }),

  get: (id) => request(`/reports/${id}`, { method: 'GET' }),

  getByDataset: (datasetId) => request(`/reports/dataset/${datasetId}`, { method: 'GET' }),

  setLayout: (id, layoutTemplate) => request(`/reports/${id}`, { method: 'PUT', body: JSON.stringify({ layoutTemplate }) }),

  update: (id, fields) => request(`/reports/${id}`, { method: 'PUT', body: JSON.stringify(fields) }),

  remove: (id) => request(`/reports/${id}`, { method: 'DELETE' }),
};

export const aiApi = {
  generate: ({ kind, facts }) =>
    request('/ai/generate', { method: 'POST', body: JSON.stringify({ kind, facts }) }),
};

export const usersApi = {
  list: () => request('/users', { method: 'GET' }),

  create: ({ name, email, role, teamId, temporaryPassword, roleTitle }) =>
    request('/users', {
      method: 'POST',
      body: JSON.stringify({ name, email, role, teamId, temporaryPassword, roleTitle }),
    }),

  update: (userId, fields) =>
    request(`/users/${userId}`, { method: 'PUT', body: JSON.stringify(fields) }),

  resetPassword: (userId, temporaryPassword) =>
    request(`/users/${userId}/reset-password`, { method: 'PUT', body: JSON.stringify({ temporaryPassword }) }),

  remove: (userId) => request(`/users/${userId}`, { method: 'DELETE' }),

  changeMyPassword: ({ currentPassword, newPassword }) =>
    request('/users/me/password', { method: 'PUT', body: JSON.stringify({ currentPassword, newPassword }) }),
};

export const paymentsApi = {
  activate: ({ plan, billing }) =>
    request('/payments/activate', { method: 'POST', body: JSON.stringify({ plan, billing }) }),
};

export const notificationsApi = {
  list: () => request('/notifications', { method: 'GET' }),

  markRead: (id) => request('/notifications/read', { method: 'PUT', body: JSON.stringify(id ? { id } : {}) }),

  clear: () => request('/notifications', { method: 'DELETE' }),
};
