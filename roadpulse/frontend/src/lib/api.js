import { API_BASE_URL } from './constants';

function buildQuery(params = {}) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '' && value !== 'all') {
      qs.set(key, value);
    }
  });
  const str = qs.toString();
  return str ? `?${str}` : '';
}

async function handleJson(response) {
  if (!response.ok) {
    if (response.status === 401 && !response.url.includes("/auth/") && !response.url.endsWith("/me")) location.reload();
    let detail = `Request failed (${response.status})`;
    try {
      const payload = await response.json();
      if (payload?.detail) detail = typeof payload.detail === "string" ? payload.detail : "Check your username and password length.";
    } catch {
      // ignore non-JSON error bodies
    }
    throw new Error(detail);
  }
  return response.json();
}

export async function fetchHealth() {
  const res = await fetch(`${API_BASE_URL}/api/health`);
  return handleJson(res);
}

export async function fetchHazards(filters = {}) {
  const res = await fetch(`${API_BASE_URL}/api/hazards${buildQuery(filters)}`);
  return handleJson(res);
}

export async function fetchStats(city = '') {
  const res = await fetch(`${API_BASE_URL}/api/stats${buildQuery({ city })}`);
  return handleJson(res);
}

export async function fetchHazardDetail(id) {
  const res = await fetch(`${API_BASE_URL}/api/hazards/${id}`);
  return handleJson(res);
}

export async function previewHazardAnalysis({ file, hazardType, city = '', wardOrArea = '' }) {
  const form = new FormData();
  form.append('image', file);
  form.append('hazard_type', hazardType);
  if (city) form.append('city', city);
  if (wardOrArea) form.append('ward_or_area', wardOrArea);

  const res = await fetch(`${API_BASE_URL}/api/hazards/analyze`, {
    method: 'POST',
    body: form,
  });
  return handleJson(res);
}

export async function submitHazard({
  file,
  hazardType,
  latitude,
  longitude,
  note = '',
  city = '',
  wardOrArea = '',
}) {
  const form = new FormData();
  form.append('image', file);
  form.append('hazard_type', hazardType);
  form.append('latitude', String(latitude));
  form.append('longitude', String(longitude));
  form.append('note', note);
  form.append('city', city);
  form.append('ward_or_area', wardOrArea);

  const res = await fetch(`${API_BASE_URL}/api/hazards/analyze-and-submit`, {
    method: 'POST',
    body: form,
  });
  return handleJson(res);
}

export async function confirmHazard(id) {
  const res = await fetch(`${API_BASE_URL}/api/hazards/${id}/confirm`, {
    method: 'POST',
  });
  return handleJson(res);
}

export async function resolveHazard(id) {
  const res = await fetch(`${API_BASE_URL}/api/hazards/${id}/resolve`, {
    method: 'PATCH',
  });
  return handleJson(res);
}

export function getCsvExportUrl(filters = {}) {
  return `${API_BASE_URL}/api/reports/export/csv${buildQuery(filters)}`;
}

export function getPdfExportUrl(filters = {}) {
  return `${API_BASE_URL}/api/reports/export/pdf${buildQuery(filters)}`;
}

export async function request(path, options={}) {
  const response=await fetch(API_BASE_URL+'/api'+path,{credentials:'include',...options});
  if (response.status===401 && !path.startsWith('/auth') && path!=='/me') location.reload();
  return handleJson(response);
}
