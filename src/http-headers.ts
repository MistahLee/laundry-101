/** Headers safe to send on API responses and on the Vite dev server. */
export const baselineSecurityHeaders: Record<string, string> = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "no-referrer",
  "X-Frame-Options": "DENY",
  "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
};

/**
 * Document policy for the built site. It is not applied to the Vite dev server:
 * the dev client needs inline scripts and a websocket.
 */
export const contentSecurityPolicy = [
  "default-src 'self'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  "script-src 'self'",
  "style-src 'self' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  "img-src 'self' data:",
  "connect-src 'self'",
].join("; ");

export const documentSecurityHeaders: Record<string, string> = {
  ...baselineSecurityHeaders,
  "Content-Security-Policy": contentSecurityPolicy,
};
