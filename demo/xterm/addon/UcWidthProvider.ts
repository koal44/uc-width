import { type IUnicodeVersionProvider } from '@xterm/xterm';
import { ucWidthStep, type UcWidthOptionsCtrl0, type UcWidthStepState } from '../../../src/uc-width';
import { UnicodeService } from './UnicodeService';

export class UcWidthProvider implements IUnicodeVersionProvider {
  private opts: UcWidthOptionsCtrl0 = { nul: 0, control: 0, ambiguous: 1 };
  public readonly version = '17';

  public wcwidth(cp: number): 0 | 1 | 2 {
    // stateless wcwidth(cp) can't account for ZWJ/VS16/combining; it's here only
    // because the interface asked for it. For tests, measure strings via ucWidth(str)
    // instead of single codepoints.
    return ucWidthStep(cp, { base: 0, baseWidth: 0, pendingZwj: false }, this.opts).cpWidth;
  }

  public charProperties(cp: number, preceding: number): number {
    const prevState = extractState(preceding);
    const { clusterWidth, shouldJoin, state } = ucWidthStep(cp, prevState, this.opts);
    const stateValue = createStateValue(state);

    return UnicodeService.createPropertyValue(stateValue, clusterWidth, shouldJoin);
  }
}

// State layout in the 24-bit "char kind" field:
//   bit 0      : pendingZwj
//   bits 1–2   : baseWidth (0..3)
//   bits 3–23  : base codepoint (21 bits)
// UnicodeService.createPropertyValue() uses these 24 bits for kind and the low 3 bits for
// width/shouldJoin, leaving the top 5 bits of the 32-bit value unused (treated as reserved).
export function createStateValue(state: UcWidthStepState): number {
  const pendingBit = state.pendingZwj ? 1 : 0;
  const baseWidthBits = state.baseWidth & 0x3;
  return (state.base << 3) | (baseWidthBits << 1) | pendingBit;
}

export function extractState(props: number): UcWidthStepState {
  const bits = UnicodeService.extractCharKind(props);
  if (bits === 0) return { base: 0, baseWidth: 0, pendingZwj: false };

  const pendingZwj = (bits & 0x1) !== 0;
  const baseWidth = ((bits >>> 1) & 0x3) as 0 | 1 | 2;
  const base = bits >>> 3;
  return { pendingZwj, baseWidth, base };
}
