import { describe, expect, it } from 'vitest';
import { pickQualificationPrize } from './prize-draw.js';

function rng(...values: number[]) {
  const queue = [...values];
  return (_max: number) => {
    const next = queue.shift();
    if (next == null) throw new Error('rng exhausted');
    return next;
  };
}

const A = { id: 1, remaining: 10, name: 'A' };
const B = { id: 2, remaining: 5, name: 'B' };
const rates = [
  { prize_id: 1, basis_points: 100_000 },
  { prize_id: 2, basis_points: 200_000 },
];

describe('pickQualificationPrize', () => {
  it('keeps configured odds while every prize still has stock', () => {
    expect(
      pickQualificationPrize([A, B], rates, rng(50_000, 50_000))?.name,
    ).toBe('A');
    expect(
      pickQualificationPrize([A, B], rates, rng(150_000, 100_000))?.name,
    ).toBe('B');
    expect(
      pickQualificationPrize([A, B], rates, rng(300_000, 0)),
    ).toBeUndefined();
  });

  it('does not change odds when remaining stock falls but stays above zero', () => {
    const lowA = { ...A, remaining: 1 };
    expect(
      pickQualificationPrize([lowA, B], rates, rng(50_000, 50_000))?.name,
    ).toBe('A');
    expect(
      pickQualificationPrize([lowA, B], rates, rng(300_000, 0)),
    ).toBeUndefined();
  });

  it('gives a sold-out prize share to remaining prizes, not to thanks', () => {
    const goneA = { ...A, remaining: 0 };
    expect(
      pickQualificationPrize([goneA, B], rates, rng(50_000, 0))?.name,
    ).toBe('B');
    expect(
      pickQualificationPrize([goneA, B], rates, rng(250_000, 0))?.name,
    ).toBe('B');
    expect(
      pickQualificationPrize([goneA, B], rates, rng(300_000, 0)),
    ).toBeUndefined();
  });

  it('returns thanks when nothing is left in stock', () => {
    expect(
      pickQualificationPrize(
        [
          { ...A, remaining: 0 },
          { ...B, remaining: 0 },
        ],
        rates,
        rng(1),
      ),
    ).toBeUndefined();
  });
});
