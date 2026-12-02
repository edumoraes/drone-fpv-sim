/** Perfil de rates no formato "Betaflight" (RC Rate / Super Rate / Expo). */
export interface RateProfile {
  rcRate: number;
  superRate: number;
  expo: number;
}

const clamp = (v: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, v));

/**
 * Converte a deflexão do stick (-1..1) em velocidade angular desejada (graus/s),
 * usando a mesma curva do Betaflight.
 */
export function betaflightRate(stick: number, p: RateProfile): number {
  let x = clamp(stick, -1, 1);
  const abs = Math.abs(x);
  if (p.expo) x = x * abs ** 3 * p.expo + x * (1 - p.expo);

  const rcRate = p.rcRate > 2 ? p.rcRate + (p.rcRate - 2) * 14.54 : p.rcRate;
  let rate = 200 * rcRate * x;
  if (p.superRate) rate *= 1 / clamp(1 - abs * p.superRate, 0.01, 1);
  return rate;
}

export function maxRate(p: RateProfile): number {
  return betaflightRate(1, p);
}
