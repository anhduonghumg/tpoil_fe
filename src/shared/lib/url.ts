export const toAbsUrl = (url?: string | null) => {
  if (!url) return undefined;
  if (url.startsWith("http://") || url.startsWith("https://")) return url;

  // Vite proxies /static and /api on the current origin during development.
  if (import.meta.env.DEV) return url;
  const apiOrigin = import.meta.env.VITE_API_URL || "";
  return `${apiOrigin}${url}`;
};
