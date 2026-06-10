export function toCents(input: string | number): number | null {
  const n = typeof input === "number" ? input : parseFloat(String(input).replace(/[,$\s]/g, ""));
  if (!isFinite(n) || n < 0) return null;
  return Math.round(n * 100);
}

export function fmtUSD(cents: number): string {
  const sign = cents < 0 ? "-" : "";
  const v = Math.abs(cents) / 100;
  return `${sign}$${v.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export function usdToPkr(cents: number, rate: number): number {
  return Math.round((cents / 100) * rate);
}

export function fmtPKR(rupees: number): string {
  const sign = rupees < 0 ? "-" : "";
  return `${sign}\u20A8${Math.abs(rupees).toLocaleString("en-US", { maximumFractionDigits: 0 })}`;
}

export function fmtRate(rate: number): string {
  return rate.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export function fmtDate(iso: string | null): string {
  if (!iso) return "no date";
  const [y, m, d] = iso.split("-").map(Number);
  if (!y || !m || !d) return iso;
  return `${d} ${MONTHS[m - 1]} ${y}`;
}

export function todayISO(): string {
  return new Date().toISOString().slice(0, 10);
}
