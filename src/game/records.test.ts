import { describe, expect, it } from 'vitest';
import { formatLap, parseRecords } from './records';

describe('parseRecords', () => {
  it('lê os recordes salvos', () => {
    expect(parseRecords(JSON.stringify({ corrida: 41.5, treino: 63.25 }))).toEqual({ corrida: 41.5, treino: 63.25 });
  });

  it('sem nada salvo ou com JSON inválido, começa vazio', () => {
    expect(parseRecords(null)).toEqual({});
    expect(parseRecords('{nope')).toEqual({});
    expect(parseRecords('[1, 2]')).toEqual({});
  });

  it('descarta tempos que não são números positivos', () => {
    expect(parseRecords(JSON.stringify({ a: 'x', b: -3, c: 0, d: null, e: 12 }))).toEqual({ e: 12 });
  });
});

describe('formatLap', () => {
  it('mostra segundos com centésimos e minutos só quando passa de um', () => {
    expect(formatLap(45.1)).toBe('45.10');
    expect(formatLap(7.456)).toBe('07.46');
    expect(formatLap(65.326)).toBe('1:05.33');
    expect(formatLap(59.999)).toBe('1:00.00');
  });
});
