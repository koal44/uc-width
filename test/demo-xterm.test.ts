import { describe, it, expect } from 'vitest';
import { initialUcWidthState, type UcWidthState } from '../src/uc-width.js';
import { UnicodeService } from '../demo/_addon/UnicodeService.js';
import { packState, unpackState } from '../demo/_addon/UcWidthProvider.js';

function roundTrip(state: UcWidthState, width: 0 | 1 | 2, join: boolean): UcWidthState {
  const kind = packState(state);
  const props = UnicodeService.createPropertyValue(kind, width, join);
  return unpackState(props);
}

describe('UcWidthProvider state packing', () => {
  it('init state is 0', () => {
    expect(packState(initialUcWidthState())).toBe(0);
    expect(unpackState(0)).toEqual(initialUcWidthState());
  });

  it('unpackState ignores width/join bits in init state', () => {
    // width/join bits should not affect decoding of init kind
    const props0 = UnicodeService.createPropertyValue(0, 0, false);
    const props1 = UnicodeService.createPropertyValue(0, 2, true);

    expect(unpackState(props0)).toEqual(initialUcWidthState());
    expect(unpackState(props1)).toEqual({ ...initialUcWidthState(), clusterWidth: 2 });
  });

  it('round-trips each field independently', () => {
    // baseline
    {
      const s = initialUcWidthState();
      const r = roundTrip(s, 0, false);
      expect(r).toEqual({ ...s, clusterWidth: 0 });
    }

    // 1-bit fields
    {
      const s = initialUcWidthState();
      s.m.canNarrowVs15 = true;
      expect(roundTrip(s, 2, true)).toEqual({ ...s, clusterWidth: 2 });
    }
    {
      const s = initialUcWidthState();
      s.m.canWidenVs16 = true;
      expect(roundTrip(s, 1, false)).toEqual({ ...s, clusterWidth: 1 });
    }
    {
      const s = initialUcWidthState();
      s.g.started = true;
      expect(roundTrip(s, 1, true)).toEqual({ ...s, clusterWidth: 1 });
    }
    {
      const s = initialUcWidthState();
      s.g.riOdd = true;
      expect(roundTrip(s, 0, true)).toEqual({ ...s, clusterWidth: 0 });
    }
    {
      const s = initialUcWidthState();
      s.g.lastProps.ep = true;
      expect(roundTrip(s, 2, false)).toEqual({ ...s, clusterWidth: 2 });
    }

    // multi-bit fields
    {
      const s = initialUcWidthState();
      s.g.epState = 3;
      expect(roundTrip(s, 2, false)).toEqual({ ...s, clusterWidth: 2 });
    }
    {
      const s = initialUcWidthState();
      s.g.incbState = 2;
      expect(roundTrip(s, 1, true)).toEqual({ ...s, clusterWidth: 1 });
    }
    {
      const s = initialUcWidthState();
      s.g.lastProps.gcb = 13;
      expect(roundTrip(s, 0, false)).toEqual({ ...s, clusterWidth: 0 });
    }
    {
      const s = initialUcWidthState();
      s.g.lastProps.incb = 3;
      expect(roundTrip(s, 2, true)).toEqual({ ...s, clusterWidth: 2 });
    }
  });

  it('packState layout is stable', () => {
    const s = initialUcWidthState();
    s.m.canNarrowVs15 = true;
    s.g.started = true;
    s.g.epState = 3;
    s.g.lastProps.gcb = 13;
    s.g.lastProps.incb = 3;
    s.g.lastProps.ep = true;

    expect(packState(s)).toBe(0b0111_1101_0011_0101); // 32053
  });

});
