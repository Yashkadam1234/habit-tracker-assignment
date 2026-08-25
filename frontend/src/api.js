const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:4000/api';

function getToken() {
  return localStorage.getItem('habit_tracker_token');
}

async function request(path, { method = 'GET', body, auth = true } = {}) {
  const headers = { 'Content-Type': 'application/json' };
  if (auth) {
    const token = getToken();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  const res = await fetch(`${API_URL}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });

  let data = null;
  const text = await res.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!res.ok) {
    const message = (data && data.error) || `Request failed (${res.status})`;
    const err = new Error(message);
    err.status = res.status;
    err.details = data && data.details;
    throw err;
  }

  return data;
}

export const api = {
  register: (email, password, timezone) =>
    request('/auth/register', { method: 'POST', body: { email, password, timezone }, auth: false }),
  login: (email, password) => request('/auth/login', { method: 'POST', body: { email, password }, auth: false }),
  me: () => request('/auth/me'),
  updateTimezone: (timezone) => request('/auth/me/timezone', { method: 'PATCH', body: { timezone } }),

  listHabits: () => request('/habits'),
  createHabit: (name, description) => request('/habits', { method: 'POST', body: { name, description } }),
  updateHabit: (id, patch) => request(`/habits/${id}`, { method: 'PATCH', body: patch }),
  deleteHabit: (id) => request(`/habits/${id}`, { method: 'DELETE' }),

  checkIn: (habitId, localDate) => request(`/habits/${habitId}/checkins`, { method: 'POST', body: localDate ? { localDate } : {} }),
  listCheckins: (habitId, page = 1, pageSize = 30) =>
    request(`/habits/${habitId}/checkins?page=${page}&pageSize=${pageSize}`),
  deleteCheckin: (habitId, checkinId) => request(`/habits/${habitId}/checkins/${checkinId}`, { method: 'DELETE' }),
};

export function setToken(token) {
  localStorage.setItem('habit_tracker_token', token);
}
export function clearToken() {
  localStorage.removeItem('habit_tracker_token');
}
export { getToken };
