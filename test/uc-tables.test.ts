import { describe, expect, it } from 'vitest';
import { intersectRanges, type Range } from '../src/range.js';
import * as WC from '../src/gen/wc-tables.js';

describe('unicode width tables', () => {
  const TABLES: { name: string; ranges: readonly Range[]; }[] = [
    { name: 'CONTROL_RANGES',         ranges: WC.CONTROL_RANGES },
    { name: 'ZERO_WIDTH_RANGES',         ranges: WC.ZERO_WIDTH_RANGES },
    { name: 'EAW_WIDE_RANGES',   ranges: WC.EAW_WIDE_RANGES },
    { name: 'EAW_AMBIGUOUS_RANGES',   ranges: WC.EAW_AMBIGUOUS_RANGES },
    { name: 'VS16_CAN_WIDEN_RANGES',       ranges: WC.VS16_CAN_WIDEN_RANGES },
    { name: 'VS15_CAN_NARROW_RANGES',       ranges: WC.VS15_CAN_NARROW_RANGES },
  ];

  it('consists primarily of disjoint tables', () => {
    for (let i = 0; i < TABLES.length; i++) {
      for (let j = i + 1; j < TABLES.length; j++) {
        const ti = TABLES[i];
        const tj = TABLES[j];

        // skip known non-disjoint cases
        const allowedDisjoint = [
          ['VS16_CAN_WIDEN_RANGES', 'EAW_AMBIGUOUS_RANGES'],
          ['VS15_CAN_NARROW_RANGES', 'EAW_WIDE_RANGES'],
        ];

        if (allowedDisjoint.some(([n1, n2]) => (ti.name === n1 && tj.name === n2) || (ti.name === n2 && tj.name === n1))) {
          continue;
        }

        const overlap = intersectRanges(ti.ranges, tj.ranges);
        expect(overlap.length, `expected ${ti.name} ∩ ${tj.name} to be empty`).toBe(0);
      }
    }
  });
});
