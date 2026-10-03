// Escape LIKE wildcards so user input is matched literally.
// Postgres LIKE/ILIKE treats backslash as the default escape character,
// so \% \_ \\ match literal %, _, \ without needing an explicit ESCAPE clause.
export function escapeLike(s: string) {
  return s.replace(/[\\%_]/g, (m) => `\\${m}`)
}
