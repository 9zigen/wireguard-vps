export function fmtBytes(b: number): string {
  if (!b || b < 0) return "0 B"
  const u = ["B", "KiB", "MiB", "GiB", "TiB"]
  let i = 0
  while (b >= 1024 && i < u.length - 1) {
    b /= 1024
    i++
  }
  return `${b.toFixed(i ? 1 : 0)} ${u[i]}`
}

export function ago(ts: number, now: number): string {
  if (!ts) return "never"
  const d = Math.max(0, now - ts)
  if (d < 60) return `${d}s ago`
  if (d < 3600) return `${Math.floor(d / 60)}m ago`
  if (d < 86400) return `${Math.floor(d / 3600)}h ago`
  return `${Math.floor(d / 86400)}d ago`
}

/** split "a, b\nc" into a clean list */
export const toList = (s: string) =>
  s
    .split(/[\s,]+/)
    .map((x) => x.trim())
    .filter(Boolean)
