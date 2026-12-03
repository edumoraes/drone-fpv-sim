import type { Scenario } from '../scenario';
import { bando } from './bando';
import { cidade } from './cidade';
import { corrida } from './corrida';
import { floresta } from './floresta';
import { skate } from './skate';
import { treino } from './treino';

/** Cenários na ordem em que aparecem para escolher. */
export const SCENARIOS: readonly Scenario[] = [treino, corrida, floresta, cidade, skate, bando];

/** O cenário com esse id, ou o primeiro da lista (um id salvo que não existe mais cai nele). */
export function scenarioById(id: string): Scenario {
  return SCENARIOS.find((s) => s.id === id) ?? SCENARIOS[0];
}
