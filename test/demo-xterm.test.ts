import { describe, it, expect } from 'vitest';
import { UC_WIDTH_DEFAULTS, ucWidthStep, type UcWidthStepState } from '../src/uc-width';
import { UnicodeService } from '../demo/xterm/addon/UnicodeService';
import { createStateValue, extractState } from '../demo/xterm/addon/UcWidthProvider';

describe('UcWidthProvider state packing', () => {
  it('round-trips UcWidthState through UnicodeService bits', () => {
    const state: UcWidthStepState = { base: 0x1F9DF, clusterWidth: 2, pendingZwj: true }; // random high CP
    const value = UnicodeService.createPropertyValue(createStateValue(state), 1, false);
    const recovered = extractState(value);

    expect(recovered).toEqual(state);
  });

  it('state propagates through multi-step emoji sequence', () => {
    const seq = [...'a\u200D\uFE0F'];
    let packed = 0;

    for (const ch of seq) {
      const cp = ch.codePointAt(0)!;
      const prev = extractState(packed);
      const { state, shouldJoin } = ucWidthStep(cp, prev, UC_WIDTH_DEFAULTS);

      packed = UnicodeService.createPropertyValue(
        createStateValue(state),
        state.clusterWidth,
        shouldJoin
      );
    }

    const expectedState: UcWidthStepState = { base: 97, clusterWidth: 1, pendingZwj: false };
    expect(extractState(packed)).toEqual(expectedState);
  });
});
