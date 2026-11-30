// Comma-separated list of allowed frontend origins, e.g.
//   ALLOWED_ORIGINS=https://app.kausap.ai,https://kausap.ai
// Falls back to FRONTEND_URL (already used for Stripe redirects), then to
// localhost for local development. Defaulting to localhost is a safe
// failure mode in production: a misconfiguration here blocks the real
// frontend loudly (CORS errors in the browser) rather than opening the API
// up to arbitrary origins.
const raw =
  process.env.ALLOWED_ORIGINS ||
  process.env.FRONTEND_URL ||
  // The Vite dev server serves https (needed for Facebook Login).
  "https://localhost:5173,http://localhost:5173";

export const allowedOrigins = raw
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);
