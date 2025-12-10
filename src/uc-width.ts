import * as UC from './gen/uc-tables';
import { RangeTable, subtractRanges } from './range';

export type ucwOptions = {
  /**
   * Cell width to assign to NUL (U+0000).
   * Typical choices: 0 (default), or 1 to make it visible.
   */
  nul?: 0 | 1;

  /**
   * Cell width to assign to C0/C1 control characters (GC=Cc).
   * Typical choices: 0 (default) or -1 ('non-printable').
   */
  control?: 0 | -1;

  /**
   * Cell width to assign to East Asian Ambiguous characters (EAW=A).
   * 1 — Western terminals (default)
   * 2 — CJK-style width
   */
  ambiguous?: 1 | 2;
};

export function ucWidth(str: string, opts: ucwOptions = {}): number {
  const defaults = { nul: 0, control: 0, ambiguous: 1 };
  const { nul, control, ambiguous } = { ...defaults, ...opts };

  const controlTable = getControlTable();
  const zeroWidthTable = getZeroWidthTable();
  const wideTable = getWideTable();
  const ambiguousTable = getAmbiguousTable();
  const emojiVs16Table = ambiguous === 2 ? getEmojiVs16NoAmbTable() : getEmojiVs16Table();

  let s = 0;
  let skip = 0;
  let last: number | undefined;;

  for (const ch of str) {
    // console.log(`ch='${ch}', cp=${hex(ch.codePointAt(0))}, skip=${skip}, prevCell=${hex(last)}`);
    if (skip > 0) { skip--; continue; }

    const cp = ch.codePointAt(0)!;

    if (cp === 0x200D) { skip = 1; continue; } // ZWJ

    const width =
      cp === 0                    ? nul :
      (cp === 0xFE0F &&
        emojiVs16Table.has(last)) ? 1 :
      controlTable.has(cp)        ? control :
      zeroWidthTable.has(cp)      ? 0 :
      wideTable.has(cp)           ? 2 :
      ambiguousTable.has(cp)      ? ambiguous :
      1;

    if (width < 0) return -1;

    // console.log(`${hex(cp)}: ${width}`);
    s += width;

    if (cp === 0xFE0E || cp === 0xFE0F) {
      last = undefined;
    } else if (width > 0) {
      last = cp;
    }
  }

  return s;
}

// --- tables built from generated ranges ---

let _controlTable: RangeTable | null = null;
function getControlTable(): RangeTable {
  return _controlTable ??= new RangeTable(UC.CONTROL_RANGES);
}

let _zeroWidthTable: RangeTable | null = null;
function getZeroWidthTable(): RangeTable {
  return _zeroWidthTable ??= new RangeTable([...UC.ZW_MARK_RANGES]);
}

let _wideTable: RangeTable | null = null;
function getWideTable(): RangeTable {
  return _wideTable ??= new RangeTable([...UC.EAW_WIDE_FULL_RANGES]);
}

let _ambiguousTable: RangeTable | null = null;
function getAmbiguousTable(): RangeTable {
  return _ambiguousTable ??= new RangeTable(UC.EAW_AMBIGUOUS_RANGES);
}

let _emojiVs16Table: RangeTable | null = null;
function getEmojiVs16Table(): RangeTable {
  return _emojiVs16Table ??= new RangeTable(UC.EMOJI_VARIATION_RANGES);
}

let _emojiVs16NoAmbTable: RangeTable | null = null;
function getEmojiVs16NoAmbTable(): RangeTable {
  return _emojiVs16NoAmbTable ??= new RangeTable(
    subtractRanges(UC.EMOJI_VARIATION_RANGES, UC.EAW_AMBIGUOUS_RANGES),
  );
}
