const HTML_ESCAPE_MAP = {
  "&": "&amp;",
  "<": "&lt;",
  ">": "&gt;",
  '"': "&quot;",
  "'": "&#39;",
};

export function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (ch) => HTML_ESCAPE_MAP[ch]);
}

export function sanitizeUrl(url, { allowRelative = false } = {}) {
  const raw = String(url ?? "").trim();
  if (!raw) return "";
  if (allowRelative && raw.startsWith("/") && !raw.startsWith("//")) {
    return raw;
  }
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.href;
    }
  } catch {
    return "";
  }
  return "";
}

export function sanitizeBootstrapIcon(iconName, fallback = "bi-patch-check") {
  const raw = String(iconName ?? "").trim();
  return /^bi-[a-z0-9-]+$/i.test(raw) ? raw : fallback;
}
