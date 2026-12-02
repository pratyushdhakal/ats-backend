// One place that answers "where does the browser-facing app live?".
//
// CORS_ORIGIN is a comma-separated allow-list (a single deploy can trust a
// preview and a prod frontend). Every place that needs to BUILD a link for the
// browser (magic-link verify page, post-verify redirect, emailed application
// links) must use exactly one absolute origin — the first entry — never the raw
// comma-separated string. Joining a list into a URL produced links like
// "https://a.example,https://b.example/home", which browsers 404 on.
export const frontendOrigins: string[] = (
  process.env.CORS_ORIGIN ?? "http://localhost:3000"
)
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean)

// FRONTEND_URL wins when set (it is the canonical public app URL); otherwise
// the first trusted origin. Trailing slashes removed so `${base}${path}` never
// produces "//home".
export const frontendUrl: string = (
  process.env.FRONTEND_URL ||
  frontendOrigins[0] ||
  "http://localhost:3000"
).replace(/\/+$/, "")
