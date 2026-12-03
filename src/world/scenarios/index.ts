import type { Scenario } from '../scenario';
import { bando } from './bando';
import { treino } from './treino';

/** Cenários na ordem em que aparecem para escolher. */
export const SCENARIOS: readonly Scenario[] = [treino, bando];

/** O cenário com esse id, ou o primeiro da lista (um id salvo que não existe mais cai nele). */
export function scenarioById(id: string): Scenario {
  return SCENARIOS.find((s) => s.id === id) ?? SCENARIOS[0];
}
