import { describe, it, expect } from 'vitest';
import { INIT_MEASURE_STATE, type UcWidthStepState } from '../src/uc-width';
import { UnicodeService } from '../demo/_addon/UnicodeService';
import { packState, unpackState } from '../demo/_addon/UcWidthProvider';
import { INIT_GRAPHEME_STATE } from '../src/grapheme';

function roundTrip(state: UcWidthStepState, width: 0 | 1 | 2, join: boolean): UcWidthStepState {
  const kind = packState(state);
  const props = UnicodeService.createPropertyValue(kind, width, join);
  return unpackState(props);
}

function baseState(): UcWidthStepState {
  return {
    clusterWidth: 0,
    m: { canNarrowVs15: false, canWidenVs16: false },
    g: {
      started: false,
      riOdd: false,
      epState: 0,
      incbState: 0,
      lastProps: { gcb: 0, incb: 0, ep: false },
    },
  };
}

describe('UcWidthProvider state packing', () => {
  it('init state is 0', () => {
    expect(packState(baseState())).toBe(0);
  });

  it('baseState is init grapheme/ measure state', () => {
    expect(baseState().g).toEqual(INIT_GRAPHEME_STATE);
    expect(baseState().m).toEqual(INIT_MEASURE_STATE);
  });

  it('unpackState ignores width/join bits in init state', () => {
    // width/join bits should not affect decoding of init kind
    const props0 = UnicodeService.createPropertyValue(0, 0, false);
    const props1 = UnicodeService.createPropertyValue(0, 2, true);

    expect(unpackState(props0)).toEqual(baseState());
    expect(unpackState(props1)).toEqual({ ...baseState(), clusterWidth: 2 });
  });

  it('round-trips each field independently', () => {
    // baseline
    {
      const s = baseState();
      const r = roundTrip(s, 0, false);
      expect(r).toEqual({ ...s, clusterWidth: 0 });
    }

    // 1-bit fields
    {
      const s = baseState();
      s.m!.canNarrowVs15 = true;
      expect(roundTrip(s, 2, true)).toEqual({ ...s, clusterWidth: 2 });
    }
    {
      const s = baseState();
      s.m!.canWidenVs16 = true;
      expect(roundTrip(s, 1, false)).toEqual({ ...s, clusterWidth: 1 });
    }
    {
      const s = baseState();
      s.g!.started = true;
      expect(roundTrip(s, 1, true)).toEqual({ ...s, clusterWidth: 1 });
    }
    {
      const s = baseState();
      s.g!.riOdd = true;
      expect(roundTrip(s, 0, true)).toEqual({ ...s, clusterWidth: 0 });
    }
    {
      const s = baseState();
      s.g!.lastProps.ep = true;
      expect(roundTrip(s, 2, false)).toEqual({ ...s, clusterWidth: 2 });
    }

    // multi-bit fields
    {
      const s = baseState();
      s.g!.epState = 3;
      expect(roundTrip(s, 2, false)).toEqual({ ...s, clusterWidth: 2 });
    }
    {
      const s = baseState();
      s.g!.incbState = 2;
      expect(roundTrip(s, 1, true)).toEqual({ ...s, clusterWidth: 1 });
    }
    {
      const s = baseState();
      s.g!.lastProps.gcb = 13;
      expect(roundTrip(s, 0, false)).toEqual({ ...s, clusterWidth: 0 });
    }
    {
      const s = baseState();
      s.g!.lastProps.incb = 3;
      expect(roundTrip(s, 2, true)).toEqual({ ...s, clusterWidth: 2 });
    }
  });

  it('packState layout is stable', () => {
    const s = baseState();
    s.m!.canNarrowVs15 = true;
    s.g!.started = true;
    s.g!.epState = 3;
    s.g!.lastProps.gcb = 13;
    s.g!.lastProps.incb = 3;
    s.g!.lastProps.ep = true;

    expect(packState(s)).toBe(0b0111_1101_0011_0101); // 32053
  });

});
