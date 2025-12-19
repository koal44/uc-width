import { describe, expect, it } from 'vitest';
import { intersectRanges, type Range } from '../src/range';
import * as WC from '../src/gen/wc-tables';

describe('unicode width tables', () => {
  const TABLES: { name: string; ranges: readonly Range[]; }[] = [
    { name: 'CONTROL_RANGES',         ranges: WC.CONTROL_RANGES },
    { name: 'ZW_MARK_RANGES',         ranges: WC.ZW_MARK_RANGES },
    { name: 'EAW_WIDE_FULL_RANGES',   ranges: WC.EAW_WIDE_FULL_RANGES },
    { name: 'EAW_AMBIGUOUS_RANGES',   ranges: WC.EAW_AMBIGUOUS_RANGES },
    { name: 'EMOJI_V16_RANGES',       ranges: WC.EMOJI_V16_RANGES },
    { name: 'EMOJI_V15_RANGES',       ranges: WC.EMOJI_V15_RANGES },
  ];

  it('consists primarily of disjoint tables', () => {
    for (let i = 0; i < TABLES.length; i++) {
      for (let j = i + 1; j < TABLES.length; j++) {
        const ti = TABLES[i];
        const tj = TABLES[j];

        // skip known non-disjoint cases
        const allowedDisjoint = [
          ['EMOJI_V16_RANGES', 'EAW_AMBIGUOUS_RANGES'],
          ['EMOJI_V15_RANGES', 'EAW_WIDE_FULL_RANGES'],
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
