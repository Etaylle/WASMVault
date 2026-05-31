/**
 * Human-readable byte formatter for memory columns (Phase 16).
 *
 * `null` renders as an em-dash so "not measured on this host" is
 * visually distinct from "zero bytes". Values are base-1024
 * (KiB / MiB / GiB) per standard memory-reporting conventions.
 */
export function formatMemoryBytes(value: number | null): string {
  if (value === null) return '—';
  if (!Number.isFinite(value) || value < 0) return '—';
  if (value === 0) return '0 B';
  const units = ['B', 'KiB', 'MiB', 'GiB'];
  let v = value;
  let u = 0;
  while (v >= 1024 && u < units.length - 1) {
    v /= 1024;
    u++;
  }
  const text = v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2);
  return `${text} ${units[u]}`;
}
