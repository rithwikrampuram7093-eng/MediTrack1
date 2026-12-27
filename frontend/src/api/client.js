import axios from 'axios';
const configuredApiUrl = import.meta.env.VITE_API_URL || import.meta.env.VITE_API_BASE_URL;
const normalizedApiUrl = configuredApiUrl?.trim().replace(/\/+$/, '');
const apiBaseURL = normalizedApiUrl
  ? (/\/api$/i.test(normalizedApiUrl) ? normalizedApiUrl : `${normalizedApiUrl}/api`)
  : '/api';

// Render's free tier may need around a minute to wake after being idle.
export const api = axios.create({ baseURL: apiBaseURL, timeout: 90000, withCredentials: true, headers: { 'Content-Type': 'application/json' } });
export const paths = { health: '/health', auth: { register: '/auth/register', login: '/auth/login', me: '/auth/me', logout: '/auth/logout' }, patients: '/patients', doctors: '/doctors', departments: '/departments', appointments: '/appointments', records: '/medical-records', prescriptions: '/prescriptions', reports: '/reports', staff: '/staff', activityLogs: '/activity-logs', analytics: '/analytics/overview', portal: '/patient-portal' };
export function errorMessage(error) { return error.response?.data?.message || (error.code === 'ECONNABORTED' ? 'The server took too long to respond.' : 'Unable to connect. Check that the API server is running.'); }
