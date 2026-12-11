export function playerAge(birthDate: string | null | undefined, now = new Date()): number | null {
  if (!birthDate || !/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) return null;
  const birth = new Date(birthDate + "T00:00:00Z");
  if (!Number.isFinite(birth.valueOf()) || birth.toISOString().slice(0, 10) !== birthDate) return null;
  const beforeBirthday = now.getUTCMonth() < birth.getUTCMonth() || (now.getUTCMonth() === birth.getUTCMonth() && now.getUTCDate() < birth.getUTCDate());
  const age = now.getUTCFullYear() - birth.getUTCFullYear() - Number(beforeBirthday);
  return age >= 0 && age <= 100 ? age : null;
}

export function seasonLabel(season: number): string {
  const value = String(season);
  return value.length === 8 ? `${value.slice(0, 4)}–${value.slice(6)}` : value;
}

export function seasonRange(first: number, last: number): string {
  return first === last ? seasonLabel(first) : `${seasonLabel(first)} to ${seasonLabel(last)}`;
}

export function percentage(value: number | null | undefined): string {
  return value == null ? "—" : `${(value * 100).toFixed(1)}%`;
}

export function iceTime(seconds: number | null | undefined): string {
  if (seconds == null) return "—";
  const rounded = Math.round(seconds);
  return `${Math.floor(rounded / 60)}:${String(rounded % 60).padStart(2, "0")}`;
}
