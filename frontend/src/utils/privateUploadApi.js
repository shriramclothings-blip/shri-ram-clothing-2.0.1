import axios from 'axios';

// Strictly isolated API client for the temporary customer upload link (/upload/:token).
// Does NOT attach admin/customer JWT tokens, does NOT attach influencer headers,
// and does NOT redirect to /login on 401 (used for password-protected link errors).
const PRODUCTION_API_URL = 'https://shri-ram-clothing-2-0-1.onrender.com/api';

const baseURL = import.meta.env.MODE === 'production'
  ? PRODUCTION_API_URL
  : (import.meta.env.VITE_API_URL || '/api');

const privateUploadApi = axios.create({
  baseURL,
  timeout: 120000,
});

export default privateUploadApi;
