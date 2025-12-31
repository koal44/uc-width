import * as UC from './gen/wc-tables.js';
import { graphemeStep, initialGraphemeState, type GraphemeState } from './grapheme.js';
import { RangeTable, subtractRanges } from './range.js';

export type UcWidthOptions = {
  /**
   * Cell width to assign to NUL (U+0000).
   * Typical choices: 0 (default), or 1 to make it visible.
   */
  nul: 0 | 1;

  /**
   * Cell width to assign to C0/C1 control characters (GC=Cc).
   * Typical choices: 0 (default) or 1 (to make them visible).
   */
  control: 0 | 1;

  /**
   * Cell width to assign to East Asian Ambiguous characters (EAW=A).
   * 1 — Western terminals (default)
   * 2 — CJK-style width
   */
  ambiguous: 1 | 2;

  /**
   * Allow VS15 (U+FE0E) to narrow certain emoji to width 1.
   * 1 — allow VS15 to narrow certain emoji to 1 (default)
   * 2 — never narrow via VS15
   */
  vs15: 1 | 2;
};

export type UcWidthState = {
  clusterWidth: 0 | 1 | 2;    // current cluster width
  g: GraphemeState;
  m: MeasureState;
};

export type UcWidthStepResult = {
  shouldJoin: boolean;        // whether this cp should join the previous cluster
  deltaWidth: number;         // desired cluster width change for this cp
  state: UcWidthState;        // updated state
};

const UC_WIDTH_DEFAULTS: UcWidthOptions = { nul: 0, control: 0, ambiguous: 1, vs15: 1 };
export function ucWidthOptions(overrides: Partial<UcWidthOptions> = {}): UcWidthOptions {
  return { ...UC_WIDTH_DEFAULTS, ...overrides };
}

type MeasureState = {
  canNarrowVs15: boolean;
  canWidenVs16: boolean;
};

const INIT_MEASURE_STATE: MeasureState = {
  canNarrowVs15: false,
  canWidenVs16: false,
};

type MeasureStepResult = {
  deltaWidth: number;
  state: MeasureState;
};

let _controlTable: RangeTable | null = null;
let _zeroWidthTable: RangeTable | null = null;
let _wideTable: RangeTable | null = null;
let _ambiguousTable: RangeTable | null = null;
let _vs16CanWidenTable: RangeTable | null = null;
let _vs16CanWidenNoAmbTable: RangeTable | null = null;
let _emojiVs15Table: RangeTable | null = null;

const TABLES = {
  get control(): RangeTable { return _controlTable ??= new RangeTable(UC.CONTROL_RANGES); },
  get zeroWidth(): RangeTable { return _zeroWidthTable ??= new RangeTable([...UC.ZERO_WIDTH_RANGES]); },
  get wide(): RangeTable { return _wideTable ??= new RangeTable([...UC.EAW_WIDE_RANGES]); },
  get ambiguous(): RangeTable { return _ambiguousTable ??= new RangeTable(UC.EAW_AMBIGUOUS_RANGES); },
  get vs16CanWiden(): RangeTable { return _vs16CanWidenTable ??= new RangeTable(UC.VS16_CAN_WIDEN_RANGES); },
  get vs16CanWidenNoAmb(): RangeTable {
    return _vs16CanWidenNoAmbTable ??= new RangeTable(
      subtractRanges(UC.VS16_CAN_WIDEN_RANGES, UC.EAW_AMBIGUOUS_RANGES),
    );
  },
  get emojiVs15Wide(): RangeTable { return _emojiVs15Table ??= new RangeTable(UC.VS15_CAN_NARROW_RANGES); },
};

export function ucWidth(str: string, opts: Partial<UcWidthOptions> = {}): number {
  const fullOpts = ucWidthOptions(opts);

  let total = 0;
  let state: UcWidthState = initialUcWidthState();

  for (const ch of str) {
    const cp = ch.codePointAt(0)!;
    const prevClusterWidth = state.clusterWidth;
    const step = ucWidthStep(cp, fullOpts, state);

    if (!step.shouldJoin) total += prevClusterWidth;

    state = step.state;
  }

  total += state.clusterWidth;
  return total;
}

export function ucWidthStep(cp: number, opts: UcWidthOptions, state?: UcWidthState): UcWidthStepResult {
  state ??= initialUcWidthState();

  // fast path for printable ASCII
  if (cp >= 0x20 && cp <= 0x7E) {
    const canWidenVs16 = cp === 0x23 || cp === 0x2A || (cp >= 0x30 && cp <= 0x39); // '#', '*', '0'..'9' (keycap bases)
    return {
      shouldJoin: false,
      deltaWidth: 1,
      state: {
        clusterWidth: 1,
        g: { ...initialGraphemeState(), started: true },
        m: { canNarrowVs15: false, canWidenVs16 },
      },
    };
  }

  let { clusterWidth } = state;
  const gResult = graphemeStep(cp, state.g);
  const mResult = measureStep(cp, opts, state.m);

  if (!gResult.shouldJoin) {
    clusterWidth = 0;
  }

  const x = clusterWidth + mResult.deltaWidth;
  clusterWidth = x <= 0 ? 0 : x >= 2 ? 2 : 1; // clamp to 0..2

  return {
    shouldJoin: gResult.shouldJoin,
    deltaWidth: mResult.deltaWidth,
    state: { clusterWidth, g: gResult.state, m: mResult.state },
  };
}

// not needed to run the stepper, but could be useful for bit packing
export function initialUcWidthState(): UcWidthState {
  return {
    clusterWidth: 0,
    g: initialGraphemeState(),
    m: { ...INIT_MEASURE_STATE },
  };
}

function measureStep(cp: number, opts: UcWidthOptions, state?: MeasureState): MeasureStepResult {
  let { canNarrowVs15, canWidenVs16 } = state ?? INIT_MEASURE_STATE;
  let deltaWidth = 1;

  if (TABLES.control.has(cp)) {
    deltaWidth = cp === 0 ? opts.nul : opts.control;
  } else if (opts.vs15 === 1 && canNarrowVs15 && cp === 0xFE0E) {
    deltaWidth = -1; // narrowing
  } else if (canWidenVs16 && cp === 0xFE0F) {
    deltaWidth = 1; // widening
  } else if (TABLES.zeroWidth.has(cp)) {
    deltaWidth = 0;
  } else if (TABLES.wide.has(cp) || (opts.ambiguous === 2 && TABLES.ambiguous.has(cp))) {
    deltaWidth = 2;
  }

  canNarrowVs15 = TABLES.emojiVs15Wide.has(cp);
  canWidenVs16 = opts.ambiguous === 1 ?
    TABLES.vs16CanWiden.has(cp) : TABLES.vs16CanWidenNoAmb.has(cp);

  return { deltaWidth, state: { canNarrowVs15, canWidenVs16 } };
}
