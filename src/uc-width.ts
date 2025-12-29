import * as UC from './gen/wc-tables';
import { graphemeStep, INIT_GRAPHEME_STATE, type GraphemeStepState } from './grapheme';
import { RangeTable, subtractRanges } from './range';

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

export type UcWidthStepState = {
  clusterWidth: number;       // current cluster width
  g?: GraphemeStepState;
  m?: MeasureStepState;
};

export type UcWidthStepResult = {
  shouldJoin: boolean;        // whether this cp should join the previous cluster
  deltaWidth: number;         // desired cluster width change for this cp
  state: UcWidthStepState;    // updated state
};

export const UC_WIDTH_DEFAULTS: UcWidthOptions = { nul: 0, control: 0, ambiguous: 1, vs15: 1 };

type MeasureStepState = {
  canNarrowVs15: boolean;
  canWidenVs16: boolean;
}

export const INIT_MEASURE_STATE: MeasureStepState = {
  canNarrowVs15: false,
  canWidenVs16: false,
};

type MeasureStepResult = {
  deltaWidth: number;
  state: MeasureStepState;
}

let _controlTable: RangeTable | null = null;
let _zeroWidthTable: RangeTable | null = null;
let _wideTable: RangeTable | null = null;
let _ambiguousTable: RangeTable | null = null;
let _emojiVs16Table: RangeTable | null = null;
let _emojiVs16NoAmbTable: RangeTable | null = null;
let _emojiVs15Table: RangeTable | null = null;

export const TABLES = {
  get control(): RangeTable { return _controlTable ??= new RangeTable(UC.CONTROL_RANGES); },
  get zeroWidth(): RangeTable { return _zeroWidthTable ??= new RangeTable([...UC.ZW_MARK_RANGES]); },
  get wide(): RangeTable { return _wideTable ??= new RangeTable([...UC.EAW_WIDE_FULL_RANGES]); },
  get ambiguous(): RangeTable { return _ambiguousTable ??= new RangeTable(UC.EAW_AMBIGUOUS_RANGES); },
  get emojiVs16Narrow(): RangeTable { return _emojiVs16Table ??= new RangeTable(UC.EMOJI_V16_RANGES); },
  get emojiVs16NarrowNoAmb(): RangeTable {
    return _emojiVs16NoAmbTable ??= new RangeTable(
      subtractRanges(UC.EMOJI_V16_RANGES, UC.EAW_AMBIGUOUS_RANGES),
    );
  },
  get emojiVs15Wide(): RangeTable { return _emojiVs15Table ??= new RangeTable(UC.EMOJI_V15_RANGES); },
};

export function ucWidth(str: string, opts: Partial<UcWidthOptions> = {}): number {
  const fullOpts = { ...UC_WIDTH_DEFAULTS, ...opts };

  let total = 0;
  let state: UcWidthStepState = { clusterWidth: 0 };

  for (const ch of str) {
    const cp = ch.codePointAt(0)!;
    const prevClusterWidth = state.clusterWidth;
    const step = ucWidthStep(cp, state, fullOpts);

    if (!step.shouldJoin) total += prevClusterWidth;

    state = step.state;
  }

  total += state.clusterWidth;
  return total;
}

export function ucWidthStep(cp: number, state: UcWidthStepState, opts: UcWidthOptions): UcWidthStepResult {
  if (cp >= 0x20 && cp <= 0x7E) { // fast path for printable ASCII
    return {
      shouldJoin: false,
      deltaWidth: 1,
      state: {
        clusterWidth: 1,
        g: { ...INIT_GRAPHEME_STATE, started: true },
        m: {
          canNarrowVs15: false,
          canWidenVs16: cp === 0x23 || cp === 0x2A || (cp >= 0x30 && cp <= 0x39), // '#', '*', '0'..'9' (keycap bases)
        },
      },
    };
  }

  let { clusterWidth } = state;
  const gResult = graphemeStep(cp, state.g);
  const mResult = measureStep(cp, opts, state.m);

  if (!gResult.shouldJoin) {
    clusterWidth = 0;
  }

  clusterWidth = applyDeltaClamp0_2(clusterWidth, mResult.deltaWidth);

  return {
    shouldJoin: gResult.shouldJoin,
    deltaWidth: mResult.deltaWidth,
    state: { clusterWidth, g: gResult.state, m: mResult.state },
  };
}

function measureStep(cp: number, opts: UcWidthOptions, state?: MeasureStepState): MeasureStepResult {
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
    TABLES.emojiVs16Narrow.has(cp) : TABLES.emojiVs16NarrowNoAmb.has(cp);

  return { deltaWidth, state: { canNarrowVs15, canWidenVs16 } };
}

function applyDeltaClamp0_2(clusterWidth: number, deltaWidth: number): number {
  const x = clusterWidth + deltaWidth;
  return x < 0 ? 0 : x > 2 ? 2 : x;
}
