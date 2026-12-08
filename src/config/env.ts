
export const ENV = {
  API_URL: import.meta.env.VITE_API_URL as string,
  API_PREFIX: import.meta.env.VITE_API_PREFIX || '',
  API_VERSION: import.meta.env.VITE_API_VERSION || '',
  XSRF_COOKIE: import.meta.env.VITE_XSRF_COOKIE || '',
  XSRF_HEADER: import.meta.env.VITE_XSRF_HEADER || '',
};

// Dev gọi qua proxy của Vite để localhost không phụ thuộc địa chỉ API LAN được nạp từ môi trường.
export const API_BASE = import.meta.env.DEV
  ? ENV.API_PREFIX || '/api'
  : [ENV.API_URL, ENV.API_PREFIX].filter(Boolean).join('');
