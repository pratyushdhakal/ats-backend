// URL-safe slug from a title (lowercase, ascii, hyphen-joined, max 60).
export function slugify(title) {
    const base = title
        .toLowerCase()
        .trim()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 60);
    return base || "job";
}
