// utils-range.test.ts
import { describe, it, expect } from 'vitest';
import {
  type Range,
  normalizeRanges,
  subtractRanges,
  intersectRanges,
} from '../src/range.js';

describe('normalizeRanges', () => {
  it('merges overlapping and adjacent ranges and sorts them', () => {
    const input: Range[] = [
      { start: 30, end: 40 },
      { start: 10, end: 20 },
      { start: 15, end: 19 },  // overlaps with 10–20
      { start: 50, end: 60 },
      { start: 41, end: 49 },  // adjacent to 30–40
      { start: 30, end: 40 },  // duplicate
      { start: 70, end: 80 },
      { start: 69, end: 69 },  // adjacent to 70–80
    ];

    const result = normalizeRanges(input);

    expect(result).toEqual<Range[]>([
      { start: 10, end: 20 },  // 10–20 + 15–19
      { start: 30, end: 60 },  // 30–40 + 30–40 + 41–49 + 50–60
      { start: 69, end: 80 },  // 69 + 70–80
    ]);
  });

  it('throws on invalid ranges (start > end)', () => {
    expect(() =>
      normalizeRanges([
        { start: 5, end: 1 },
      ]),
    ).toThrow(/Invalid range/);
  });
});

describe('subtractRanges', () => {
  it('subtracts a mask from base over 0–100 style intervals', () => {
    // base is mostly coarse 10+ sized ranges in [0, 100)
    const base: Range[] = [
      { start: 0, end: 9 },    // [0, 9]
      { start: 10, end: 29 },  // [10, 29]
      { start: 40, end: 69 },  // [40, 69]
      { start: 80, end: 99 },  // [80, 99]
    ];

    // mask carves out a few regions:
    // - chops off tail of [0, 9]
    // - punches a hole inside [10, 29]
    // - removes [40, 69] entirely
    // - nicks the tail of [80, 99] and extends past 100
    const mask: Range[] = [
      { start: -10, end: -1 }, // entirely before base
      { start: 5, end: 14 },   // overlaps [0, 9] and [10, 29]
      { start: 20, end: 49 },  // overlaps [10, 29] and [40, 69]
      { start: 70, end: 79 },  // between base ranges
      { start: 90, end: 120 }, // chops tail of [80, 99]
    ];

    const result = subtractRanges(base, mask);

    // Manual reasoning:
    // [0, 9]  - [5, 14]   -> [0, 4]
    // [10,29] - [5, 14]   -> [15,29]
    // [15,29] - [20,49]   -> [15,19]
    // [40,69] - [20,49]   -> [50,69]
    // [50,69] - ...       -> removed by [20,49] (already handled above)
    // [80,99] - [90,120]  -> [80,89]
    //
    // So final: [0,4], [15,19], [50,69], [80,89]
    expect(result).toEqual<Range[]>([
      { start: 0, end: 4 },
      { start: 15, end: 19 },
      { start: 50, end: 69 },
      { start: 80, end: 89 },
    ]);
  });

  it('returns base unchanged when mask is empty', () => {
    const base: Range[] = [
      { start: 10, end: 30 },
      { start: 40, end: 60 },
    ];

    const result = subtractRanges(base, []);

    expect(result).toEqual<Range[]>([
      { start: 10, end: 30 },
      { start: 40, end: 60 },
    ]);
  });
});

describe('intersectRanges', () => {
  it('computes intersections over a 0–100 style scenario', () => {
    const a: Range[] = [
      { start: 0, end: 9 },
      { start: 10, end: 30 },
      { start: 40, end: 60 },
      { start: 70, end: 90 },
    ];

    const b: Range[] = [
      { start: 5, end: 15 },
      { start: 25, end: 35 },
      { start: 50, end: 80 },
    ];

    const result = intersectRanges(a, b);

    // Intersections:
    // [0, 9]  ∩ [5, 15]  -> [5, 9]
    // [10,30] ∩ [5, 15]  -> [10,15]
    // [10,30] ∩ [25,35]  -> [25,30]
    // [40,60] ∩ [50,80]  -> [50,60]
    // [70,90] ∩ [50,80]  -> [70,80]
    expect(result).toEqual<Range[]>([
      { start: 5, end: 15 },
      { start: 25, end: 30 },
      { start: 50, end: 60 },
      { start: 70, end: 80 },
    ]);
  });

  it('returns empty when there is no overlap', () => {
    const a: Range[] = [{ start: 0, end: 10 }];
    const b: Range[] = [{ start: 20, end: 30 }];

    const result = intersectRanges(a, b);

    expect(result).toEqual<Range[]>([]);
  });
});
