/** Melhores voltas por cenário (segundos), guardadas no navegador. */
export type LapRecords = Record<string, number>;

export const RECORDS_KEY = 'drone-fpv-sim:best-laps';

export function parseRecords(raw: string | null): LapRecords {
  let saved: unknown;
  try {
    saved = raw ? JSON.parse(raw) : {};
  } catch {
    return {};
  }
  if (typeof saved !== 'object' || saved === null || Array.isArray(saved)) return {};
  const out: LapRecords = {};
  for (const [id, time] of Object.entries(saved)) {
    if (typeof time === 'number' && Number.isFinite(time) && time > 0) out[id] = time;
  }
  return out;
}

/** Tempo de volta como no cronômetro: 1:05.32 ou 45.10. */
export function formatLap(seconds: number): string {
  const t = Math.round(seconds * 100) / 100;
  const m = Math.floor(t / 60);
  const s = (t - m * 60).toFixed(2).padStart(5, '0');
  return m > 0 ? `${m}:${s}` : s;
}
