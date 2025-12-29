import { describe, it, expect } from 'vitest';
import {
  UC_WIDTH_DEFAULTS,
  ucWidthStep,
  type UcWidthStepResult,
  type UcWidthOptions,
  type UcWidthStepState,
  ucWidth,
} from '../src/uc-width';

type Step = UcWidthStepResult & { cp: number; };

function runSteps(str: string, opts: UcWidthOptions = UC_WIDTH_DEFAULTS): Step[] {
  let state: UcWidthStepState = { clusterWidth: 0 };
  const out: Step[] = [];

  for (const ch of str) {
    const cp = ch.codePointAt(0)!;
    const res = ucWidthStep(cp, state, opts);
    out.push({ cp, ...res });
    state = res.state;
  }

  return out;
}

// summarize steps
function summarizeSteps(str: string, opts: UcWidthOptions = UC_WIDTH_DEFAULTS) {
  const steps = runSteps(str, opts);

  return {
    shouldJoins: steps.map((r) => r.shouldJoin),
    deltaWidths: steps.map((r) => r.deltaWidth),
    clusterWidths: steps.map((r) => r.state.clusterWidth),
  };
}

function toCPString(str: string) {
  return [...str].map((ch) => `\\u{${ch.codePointAt(0)?.toString(16).padStart(4, '0')}}`).join('');
}
void toCPString('');

describe('ucWidthStep()', () => {
  it('ASCII characters start independent clusters', () => {
    const s = summarizeSteps('abc');

    expect(s.shouldJoins).toEqual([false, false, false]);
    expect(s.clusterWidths).toEqual([1, 1, 1]);
  });

  it('orphan combining mark does not join and has zero cluster width', () => {
    const s = summarizeSteps('\u0301'); // COMBINING ACUTE ACCENT

    expect(s.shouldJoins).toEqual([false]);
    expect(s.clusterWidths).toEqual([0]);
  });

  it('combining mark joins base and keeps cluster width', () => {
    const s = summarizeSteps('a\u0301'); // 'a' + COMBINING ACUTE ACCENT

    expect(s.shouldJoins).toEqual([false, true]);
    expect(s.clusterWidths).toEqual([1, 1]);
  });

  it('wide base + combining mark stays joined at width 2', () => {
    const s = summarizeSteps('界\u0301'); // CJK wide + combining mark

    expect(s.shouldJoins).toEqual([false, true]);
    expect(s.clusterWidths).toEqual([2, 2]);
  });

  it('ZWJ does not bridge arbitrary bases (a ZWJ b)', () => {
    const s = summarizeSteps('a\u200Db'); // 'a' + ZWJ + 'b'

    expect(s.shouldJoins).toEqual([false, true, false]);
    expect(s.clusterWidths).toEqual([1, 1, 1]);
  });

  it('ZWJ does not bridge to a following wide base (non-emoji)', () => {
    const s = summarizeSteps('a\u200D界'); // narrow base, ZWJ, wide cp

    expect(s.shouldJoins).toEqual([false, true, false]);
    expect(s.clusterWidths).toEqual([1, 1, 2]);
  });

  it('control characters reset base; combining does not join across them', () => {
    const s = summarizeSteps('a\u0007\u0301'); // 'a' + BEL + combining acute

    expect(s.shouldJoins).toEqual([false, false, false]);
    expect(s.clusterWidths).toEqual([1, 0, 0]);
  });

  it('NUL resets base; combining does not join across NUL', () => {
    const s = summarizeSteps('a\u0000\u0301'); // 'a' + NUL + combining acute

    expect(s.shouldJoins).toEqual([false, false, false]);
    expect(s.clusterWidths).toEqual([1, 0, 0]);
  });

  it('ZWJ is sticky-left only; a following base starts a new cluster', () => {
    const s = summarizeSteps('\u200Da'); // ZWJ + 'a'

    expect(s.shouldJoins).toEqual([false, false]);
    expect(s.clusterWidths).toEqual([0, 1]);
  });

  it('emoji VS16 (FE0F) decorates the base and may widen the cluster', () => {
    const s = summarizeSteps('\u2764\uFE0F'); // HEAVY BLACK HEART + VS16

    expect(s.shouldJoins).toEqual([false, true]);
    expect(s.clusterWidths).toEqual([1, 2]);
  });

  it('textual variant selector FE0E decorates base without changing width', () => {
    const s = summarizeSteps('\u2764\uFE0E'); // HEAVY BLACK HEART + VS15

    expect(s.shouldJoins).toEqual([false, true]);
    expect(s.clusterWidths).toEqual([1, 1]);
  });

  it('textual variant FE0E decorates base without collapsing cluster width', () => {
    const s = summarizeSteps('a\uFE0E'); // 'a' + VS15

    expect(s.shouldJoins).toEqual([false, true]);
    expect(s.clusterWidths).toEqual([1, 1]);
  });

  it('FE0F on a wide base leaves cluster width at 2', () => {
    const s = summarizeSteps('界\uFE0F'); // CJK wide + VS16

    expect(s.shouldJoins).toEqual([false, true]);
    expect(s.clusterWidths).toEqual([2, 2]);
  });

  it('VS16 is Extend and joins even after an orphan combining mark', () => {
    const s = summarizeSteps('\u0301\uFE0F'); // COMBINING ACUTE ACCENT + VS16

    expect(s.shouldJoins).toEqual([false, true]);
    expect(s.clusterWidths).toEqual([0, 0]);
  });

  it('emoji + skin tone modifier joins as one cluster', () => {
    const s = summarizeSteps('👍🏽');

    expect(s.shouldJoins).toEqual([false, true]);
    expect(s.clusterWidths).toEqual([2, 2]);
  });

  it('FE0E on a wide base must not collapse width to 1', () => {
    const s = summarizeSteps('界\uFE0E'); // CJK wide + VS15

    expect(s.shouldJoins).toEqual([false, true]);
    expect(s.clusterWidths).toEqual([2, 2]);
  });

  it('orphan FE0E/FE0F is inert', () => {
    let s = summarizeSteps('\uFE0E');
    expect(s.shouldJoins).toEqual([false]);
    expect(s.deltaWidths).toEqual([0]);
    expect(s.clusterWidths).toEqual([0]);
    expect(ucWidth('\uFE0E')).toBe(0);

    s = summarizeSteps('\uFE0F');
    expect(s.shouldJoins).toEqual([false]);
    expect(s.deltaWidths).toEqual([0]);
    expect(s.clusterWidths).toEqual([0]);
    expect(ucWidth('\uFE0F')).toBe(0);
  });

  it('ZWJ is sticky-left only; heart+VS16 forms a separate cluster that widens to 2', () => {
    const s = summarizeSteps('a\u200D\u2764\uFE0F'); // a + ZWJ + heart + VS16
    expect(s.shouldJoins).toEqual([false, true, false, true]);
    expect(s.clusterWidths).toEqual([1, 1, 1, 2]);
  });

  it('VS15 is configurable and does not have to narrow emoji', () => {
    const s = summarizeSteps('\u{1F408}\uFE0E', { ...UC_WIDTH_DEFAULTS, vs15: 2 }); // CAT + VS15

    expect(s.shouldJoins).toEqual([false, true]);
    expect(s.clusterWidths).toEqual([2, 2]); // stays wide
  });

  it('ASCII letter resets maybeVs16Narrow so orphan FE0F cannot widen it', () => {
    // First cluster widens; then letter 'a' must not inherit maybeVs16Narrow.
    const str = '\u2764\uFE0F' + 'a' + '\uFE0F';
    const s = summarizeSteps(str);
    expect(s.clusterWidths).toEqual([1, 2, 1, 1]);
  });

  it('ambiguous=2: ™ measures wide; FE0F does not make it wider than 2', () => {
    const str = '\u2122\uFE0F'; // ™ + VS16
    const s = summarizeSteps(str, { ...UC_WIDTH_DEFAULTS, ambiguous: 2 });

    // cluster width must end up 2, regardless of what deltaWidth reports.
    expect(s.clusterWidths).toEqual([2, 2]);
    expect(ucWidth(str, { ambiguous: 2 })).toBe(2);
  });

  it('ambiguous=1: ™ starts narrow; FE0F widens it to 2', () => {
    const str = '\u2122\uFE0F';
    const s = summarizeSteps(str, { ...UC_WIDTH_DEFAULTS, ambiguous: 1 });

    expect(s.clusterWidths).toEqual([1, 2]);
    expect(ucWidth(str, { ambiguous: 1 })).toBe(2);
  });

});

describe('grapheme segmentation (UAX #29) integration', () => {
  it('RI pair 🇩🇪 forms one grapheme-like cluster', () => {
    const str = '🇩🇪'; // REGIONAL INDICATOR SYMBOL LETTER D + LETTER E, \u{1f1e9}\u{1f1ea}
    const s = summarizeSteps(str);
    // console.log(str, toCPString(str), s.shouldJoins);
    expect(s.shouldJoins).toEqual([false, true]);
    expect(s.clusterWidths).toEqual([1, 2]);
    expect(ucWidth(str)).toBe(2);
  });

  it('RI run of length 3 🇦🇧🇨 is [🇦🇧][🇨] as grapheme clusters', () => {
    const str = '🇦🇧🇨'; // \u{1f1e6}\u{1f1e7}\u{1f1e8}
    const s = summarizeSteps(str);
    // console.log(str, toCPString(str), s.shouldJoins);
    expect(s.shouldJoins).toEqual([false, true, false]);
    expect(s.clusterWidths).toEqual([1, 2, 1]);
    expect(ucWidth(str)).toBe(3);
  });

  it('RI run of length 4 🇦🇧🇨🇩 is [🇦🇧][🇨🇩] as grapheme clusters', () => {
    const str = '🇦🇧🇨🇩'; // \u{1f1e6}\u{1f1e7}\u{1f1e8}\u{1f1e9}
    const s = summarizeSteps(str);
    // console.log(str, toCPString(str), s.shouldJoins);
    expect(s.shouldJoins).toEqual([false, true, false, true]);
    expect(s.clusterWidths).toEqual([1, 2, 1, 2]);
    expect(ucWidth(str)).toBe(4);
  });

  it('emoji ZWJ sequence 👩‍❤️‍💋‍👩 forms one cluster (grapheme-like)', () => {
    const str = '👩‍❤️‍💋‍👩'; // \u{1f469}\u{200d}\u{2764}\u{fe0f}\u{200d}\u{1f48b}\u{200d}\u{1f469}
    const s = summarizeSteps(str);
    // console.log(str, toCPString(str), s.shouldJoins);
    expect(s.shouldJoins).toEqual([false, true, true, true, true, true, true, true]);
    expect(s.clusterWidths).toEqual([2, 2, 2, 2, 2, 2, 2, 2]);
    expect(ucWidth(str)).toBe(2);
  });

  it('keycap sequence 1️⃣ is one grapheme-like cluster', () => {
    const str = '1️⃣'; // DIGIT ONE + VS16 + COMBINING ENCLOSING KEYCAP, \u{0031}\u{fe0f}\u{20e3}
    const s = summarizeSteps(str);
    // console.log(str, toCPString(str), s.shouldJoins);
    expect(s.shouldJoins).toEqual([false, true, true]);
    expect(s.deltaWidths).toEqual([1, 1, 0]);
    expect(s.clusterWidths).toEqual([1, 2, 2]);
    expect(ucWidth(str)).toBe(2);
  });

  it('Devanagari consonant + virama + consonant should be one grapheme-like cluster', () => {
    const str = 'क्‍ष'; // KA + VIRAMA + ZWJ? + KSSA (depending on how you type it), \u{915}\u{94d}\u{200d}\u{937}
    const s = summarizeSteps(str);
    // console.log(str, toCPString(str), s.shouldJoins);
    expect(s.shouldJoins).toEqual([false, true, true, true]);
    expect(s.clusterWidths).toEqual([1, 1, 1, 2]);
    expect(ucWidth(str)).toBe(2);
  });
});
