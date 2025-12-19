import { describe, expect, it } from 'vitest';
import * as GB from './gen/grapheme-break-test';
import {
  GCB, getGraphemeProps, type GraphemeProps, graphemeStep, type GraphemeStepState, INCB,
} from '../src/grapheme';
import { hexToStr } from '../src/utils';

const GCB_NAME = Object.fromEntries(
  Object.entries(GCB).map(([k, v]) => [v, k] as const)
) as Record<number, string>;

const INCB_NAME = Object.fromEntries(
  Object.entries(INCB).map(([k, v]) => [v, k] as const)
) as Record<number, string>;

function fmtMark(m: number): string {
  if (m === GB.GB_BREAK) return '÷';
  if (m === GB.GB_NOBREAK) return '×';
  return `<?>(${m})`;
}

function dumpSeq(seq: number[]): string {
  // seq looks like: [MARK, cp, MARK, cp, ..., MARK]
  const parts: string[] = [];
  for (let i = 0; i < seq.length; i += 2) {
    const mark = seq[i];
    parts.push(fmtMark(mark));
    const cp = seq[i + 1] as number | undefined;
    if (cp !== undefined) parts.push(hexToStr(cp));
  }
  return parts.join(' ');
}

function fmtProps(p?: GraphemeProps) {
  if (!p) return '<none>';
  return `gcb=${GCB_NAME[p.gcb]} incb=${INCB_NAME[p.incb]} ep=${p.ep}`;
}

function fmtState(s?: GraphemeStepState) {
  if (!s) return '<none>';
  return `riOdd=${s.riOdd}`;
}

describe('graphemeStep()', () => {
  it('matches GraphemeBreakTest.txt markers (÷ = break, × = no-break)', () => {
    const tests = GB.GRAPHEME_BREAK_TEST;

    for (let i = 0; i < tests.length; i++) {
      const seq = tests[i];

      const ctx0 = `seqIndex=${i}\nseq=${dumpSeq(seq)}`;
      expect(seq.length >= 3 && (seq.length % 2) === 1, `Bad sequence shape\n${ctx0}`).toBe(true);
      expect(seq[0], `Expected ÷ at start\n${ctx0}`).toBe(GB.GB_BREAK);
      expect(seq[seq.length - 1], `Expected ÷ at end\n${ctx0}`).toBe(GB.GB_BREAK);

      let state: GraphemeStepState | undefined;

      for (let j = 1; j < seq.length; j += 2) {
        const cp = seq[j];
        const markBefore = seq[j - 1];
        const expectedJoin = (markBefore === GB.GB_NOBREAK);

        const res = graphemeStep(cp, state);

        if (res.shouldJoin !== expectedJoin) {
          const prevCp = j >= 3 ? seq[j - 2] : undefined;
          const prevProps = prevCp === undefined ? undefined : getGraphemeProps(prevCp);
          const currProps = getGraphemeProps(cp);
          const prev = prevCp === undefined ? '<sot>' : hexToStr(prevCp);
          const ctx = [
            `seq[${i}] = "${dumpSeq(seq)}"`,
            `step ${(j - 1) / 2}: "${prev} ${fmtMark(markBefore)} ${hexToStr(cp)}"`,
            `props: ${fmtProps(prevProps)} -> ${fmtProps(currProps)}`,
            `state: ${fmtState(state)}`,
            '',
          ].join('\n');

          expect(res.shouldJoin, `Grapheme mismatch\n${ctx}`).toBe(expectedJoin);
        }

        state = res.state;
      }
    }
  });
});

