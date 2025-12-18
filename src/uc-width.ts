import * as UC from './gen/uc-tables';
import { RangeTable, subtractRanges } from './range';

export type UcWidthOptions = {
  /**
   * Cell width to assign to NUL (U+0000).
   * Typical choices: 0 (default), or 1 to make it visible.
   */
  nul: 0 | 1;

  /**
   * Cell width to assign to C0/C1 control characters (GC=Cc).
   * Typical choices: 0 (default) or -1 ('non-printable').
   */
  control: 0 | -1;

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
  base: number;               // cp of the base character (0 = no base)
  clusterWidth: 0 | 1 | 2;    // current cluster width
  pendingZwj: boolean;        // whether a ZWJ was seen before this cp
};

export type UcWidthStepResult = {
  cpWidth: -1 | 0 | 1 | 2;    // raw width for this codepoint
  shouldJoin: boolean;        // whether this cp should join the previous cluster
  state: UcWidthStepState;    // updated state
};

export type UcWidthOptionsCtrl0 = Omit<UcWidthOptions, 'control'> & { control: 0; };
export type UcWidthStepResultCtrl0 = Omit<UcWidthStepResult, 'cpWidth'> & { cpWidth: 0 | 1 | 2; };

export const UC_WIDTH_DEFAULTS: UcWidthOptionsCtrl0 = { nul: 0, control: 0, ambiguous: 1, vs15: 1 } as const satisfies UcWidthOptionsCtrl0;

let _controlTable: RangeTable | null = null;
let _zeroWidthTable: RangeTable | null = null;
let _wideTable: RangeTable | null = null;
let _ambiguousTable: RangeTable | null = null;
let _emojiVs16Table: RangeTable | null = null;
let _emojiVs16NoAmbTable: RangeTable | null = null;
let _emojiVs15Table: RangeTable | null = null;

const TABLES = {
  get control(): RangeTable { return _controlTable ??= new RangeTable(UC.CONTROL_RANGES); },
  get zeroWidth(): RangeTable { return _zeroWidthTable ??= new RangeTable([...UC.ZW_MARK_RANGES]); },
  get wide(): RangeTable { return _wideTable ??= new RangeTable([...UC.EAW_WIDE_FULL_RANGES]); },
  get ambiguous(): RangeTable { return _ambiguousTable ??= new RangeTable(UC.EAW_AMBIGUOUS_RANGES); },
  get emojiVs16(): RangeTable { return _emojiVs16Table ??= new RangeTable(UC.EMOJI_V16_RANGES); },
  get emojiVs16NoAmb(): RangeTable {
    return _emojiVs16NoAmbTable ??= new RangeTable(
      subtractRanges(UC.EMOJI_V16_RANGES, UC.EAW_AMBIGUOUS_RANGES),
    );
  },
  get emojiVs15(): RangeTable { return _emojiVs15Table ??= new RangeTable(UC.EMOJI_V15_RANGES); },
};

export function ucWidth(str: string, opts: Partial<UcWidthOptions> = {}): number {
  const fullOpts = { ...UC_WIDTH_DEFAULTS, ...opts };

  let total = 0;
  let state: UcWidthStepState = { base: 0, clusterWidth: 0, pendingZwj: false };

  for (const ch of str) {
    const cp = ch.codePointAt(0)!;
    const prevClusterWidth = state.clusterWidth;
    const step = ucWidthStep(cp, state, fullOpts);

    if (step.cpWidth === -1) return -1; // legacy 'non-printable' indicator
    if (!step.shouldJoin) total += prevClusterWidth;

    state = step.state;
  }

  total += state.clusterWidth;
  return total;
}

export function ucWidthStep(cp: number, state: UcWidthStepState, opts: UcWidthOptionsCtrl0): UcWidthStepResultCtrl0;
export function ucWidthStep(cp: number, state: UcWidthStepState, opts: UcWidthOptions): UcWidthStepResult;
export function ucWidthStep(cp: number, state: UcWidthStepState, opts: UcWidthOptions): UcWidthStepResult {
  let { base, clusterWidth } = state;
  let pendingZwj = false;
  let shouldJoin = false;
  let cpWidth: -1 | 0 | 1 | 2 = 1;
  const hadBase = !!base;

  if (state.pendingZwj) {
    cpWidth = 0;
    shouldJoin = hadBase;
  } else if (cp >= 0x20 && cp <= 0x7E) { // fast path for printable ASCII
    base = cp;
    clusterWidth = cpWidth = 1;
    return { cpWidth, shouldJoin, state: { pendingZwj, base, clusterWidth } };
  } else if (cp === 0x200D) {  // ZWJ
    pendingZwj = true;
    cpWidth = 0;
    shouldJoin = hadBase;
  } else if (TABLES.control.has(cp)) {
    cpWidth = cp === 0 ? opts.nul : opts.control;
    base = clusterWidth = 0;
  } else if (cp === 0xFE0F || cp === 0xFE0E) { // emoji finalizers, VS16 / VS15
    if (cp === 0xFE0F) { // narrow -> wide
      const emojiVs16Table = opts.ambiguous === 2 ? TABLES.emojiVs16NoAmb : TABLES.emojiVs16;
      clusterWidth = emojiVs16Table.has(base) ? 2 : clusterWidth;
    } else { // 0xFE0E, wide -> narrow
      if (opts.vs15 === 1 && clusterWidth === 2 && TABLES.emojiVs15.has(base)) clusterWidth = 1;
    }
    if (!hadBase) clusterWidth = 0;
    cpWidth = 0;
    shouldJoin = hadBase;
  } else if (TABLES.zeroWidth.has(cp)) {
    cpWidth = 0;
    shouldJoin = hadBase;
  } else if (TABLES.wide.has(cp) || (opts.ambiguous === 2 && TABLES.ambiguous.has(cp))) {
    base = cp;
    clusterWidth = cpWidth = 2;
  } else {
    base = cp;
    clusterWidth = cpWidth = 1;
  }

  return { cpWidth, shouldJoin, state: { pendingZwj, base, clusterWidth } };
}
