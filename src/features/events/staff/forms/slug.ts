function normalizeIdentifier(value: string, separator: "-" | "_"): string {
  return value
    .normalize("NFKD")
    .replaceAll(/[\u0300-\u036F]/gu, "")
    .replaceAll("đ", "d")
    .replaceAll("Đ", "d")
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/gu, separator);
}

export function toSlug(title: string): string {
  return normalizeIdentifier(title, "-")
    .replaceAll(/^-+|-+$/gu, "")
    .slice(0, 64);
}

export function toTicketKey(label: string): string {
  return normalizeIdentifier(label, "_")
    .replace(/^[^a-z]+/u, "")
    .replace(/_+$/u, "")
    .slice(0, 64);
}
