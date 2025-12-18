import { describe, it, expect } from 'vitest';
import {
  UC_WIDTH_DEFAULTS,
  ucWidthStep,
  type UcWidthStepResult,
  type UcWidthOptions,
  type UcWidthStepState,
} from '../src/uc-width';

type Step = UcWidthStepResult & { cp: number; };

function runSteps(str: string, opts: UcWidthOptions = UC_WIDTH_DEFAULTS): Step[] {
  let state: UcWidthStepState = { base: 0, clusterWidth: 0, pendingZwj: false };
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
    cpWidths: steps.map((r) => r.cpWidth),
    clusterWidths: steps.map((r) => r.state.clusterWidth),
    shouldJoins: steps.map((r) => r.shouldJoin),
    bases: steps.map((r) => r.state.base),
    basesExist: steps.map((r) => r.state.base !== 0),
  };
}

function toCPString(str: string) {
  return [...str].map((ch) => `\\u{${ch.codePointAt(0)?.toString(16).padStart(4, '0')}}`).join('');
}
void toCPString('');

const cpA = 'a'.codePointAt(0)!;

describe('ucWidthStep()', () => {
  it('ASCII characters start independent clusters', () => {
    const s = summarizeSteps('abc');

    expect(s.cpWidths).toEqual([1, 1, 1]);
    expect(s.clusterWidths).toEqual([1, 1, 1]);
    expect(s.shouldJoins).toEqual([false, false, false]);
    expect(s.basesExist).toEqual([true, true, true]);
  });

  it('orphan combining mark does not join and has zero cluster width', () => {
    const s = summarizeSteps('\u0301'); // COMBINING ACUTE ACCENT

    expect(s.cpWidths).toEqual([0]);
    expect(s.shouldJoins).toEqual([false]);
    expect(s.clusterWidths).toEqual([0]);
    expect(s.basesExist).toEqual([false]);
  });

  it('combining mark joins base and keeps cluster width', () => {
    const s = summarizeSteps('a\u0301'); // 'a' + COMBINING ACUTE ACCENT

    expect(s.cpWidths).toEqual([1, 0]);
    expect(s.clusterWidths).toEqual([1, 1]);
    expect(s.shouldJoins).toEqual([false, true]);
    expect(s.basesExist).toEqual([true, true]);
  });

  it('wide base + combining mark stays joined at width 2', () => {
    const s = summarizeSteps('界\u0301'); // CJK wide + combining mark

    expect(s.cpWidths).toEqual([2, 0]);
    expect(s.clusterWidths).toEqual([2, 2]);
    expect(s.shouldJoins).toEqual([false, true]);
    expect(s.basesExist).toEqual([true, true]);
  });

  it('ZWJ sequence joins onto base and does not change width', () => {
    const s = summarizeSteps('a\u200Db'); // 'a' + ZWJ + 'b'

    expect(s.cpWidths).toEqual([1, 0, 0]);
    expect(s.clusterWidths).toEqual([1, 1, 1]);
    expect(s.shouldJoins).toEqual([false, true, true]);
    expect(s.bases).toEqual([cpA, cpA, cpA]);
  });

  it('ZWJ + wide code point is treated as decoration and does not widen the cluster', () => {
    const s = summarizeSteps('a\u200D界'); // narrow base, ZWJ, wide cp

    expect(s.cpWidths).toEqual([1, 0, 0]);
    expect(s.clusterWidths).toEqual([1, 1, 1]);
    expect(s.shouldJoins).toEqual([false, true, true]);
    expect(s.bases).toEqual([cpA, cpA, cpA]);
  });

  it('control characters reset base; combining does not join across them', () => {
    const s = summarizeSteps('a\u0007\u0301'); // 'a' + BEL + combining acute

    expect(s.cpWidths).toEqual([1, 0, 0]);
    expect(s.clusterWidths).toEqual([1, 0, 0]);
    expect(s.shouldJoins).toEqual([false, false, false]);
    expect(s.bases).toEqual([cpA, 0, 0]);
  });

  it('NUL resets base; combining does not join across NUL', () => {
    const s = summarizeSteps('a\u0000\u0301'); // 'a' + NUL + combining acute

    expect(s.cpWidths).toEqual([1, 0, 0]);  // with nul:0
    expect(s.clusterWidths).toEqual([1, 0, 0]);
    expect(s.shouldJoins).toEqual([false, false, false]);
    expect(s.bases).toEqual([cpA, 0, 0]);
  });

  it('ZWJ without a base does not create a cluster or join', () => {
    const s = summarizeSteps('\u200Dx'); // ZWJ + 'x'

    expect(s.cpWidths).toEqual([0, 0]);
    expect(s.clusterWidths).toEqual([0, 0]);
    expect(s.shouldJoins).toEqual([false, false]);
    expect(s.bases).toEqual([0, 0]);
  });

  it('emoji VS16 (FE0F) decorates the base and may widen the cluster', () => {
    const s = summarizeSteps('\u2764\uFE0F'); // HEAVY BLACK HEART + VS16

    expect(s.cpWidths).toEqual([1, 0]);
    expect(s.shouldJoins).toEqual([false, true]);
    expect(s.clusterWidths).toEqual([1, 2]);
  });

  it('textual variant selector FE0E decorates base without changing width', () => {
    const s = summarizeSteps('\u2764\uFE0E'); // HEAVY BLACK HEART + VS15

    expect(s.cpWidths).toEqual([1, 0]);
    expect(s.shouldJoins).toEqual([false, true]);
    expect(s.clusterWidths).toEqual([1, 1]);
  });

  it('textual variant FE0E decorates base without collapsing cluster width', () => {
    const s = summarizeSteps('a\uFE0E'); // 'a' + VS15

    expect(s.cpWidths).toEqual([1, 0]);
    expect(s.clusterWidths).toEqual([1, 1]);
    expect(s.shouldJoins).toEqual([false, true]);
  });

  it('FE0F on a wide base leaves cluster width at 2', () => {
    const s = summarizeSteps('界\uFE0F'); // CJK wide + VS16

    expect(s.cpWidths).toEqual([2, 0]);
    expect(s.clusterWidths).toEqual([2, 2]);
    expect(s.shouldJoins).toEqual([false, true]);
  });

  it('FE0F after an orphan combining mark is inert and does not join', () => {
    const s = summarizeSteps('\u0301\uFE0F'); // COMBINING ACUTE ACCENT + VS16

    expect(s.cpWidths).toEqual([0, 0]);
    expect(s.clusterWidths).toEqual([0, 0]);
    expect(s.shouldJoins).toEqual([false, false]);
  });

  it('emoji + skin tone modifier joins as one cluster', () => {
    const s = summarizeSteps('👍🏽');

    expect(s.cpWidths).toEqual([2, 0]);
    expect(s.clusterWidths).toEqual([2, 2]);
    expect(s.shouldJoins).toEqual([false, true]);
  });

  it('FE0E on a wide base must not collapse width to 1', () => {
    const s = summarizeSteps('界\uFE0E'); // CJK wide + VS15

    expect(s.cpWidths).toEqual([2, 0]);
    expect(s.clusterWidths).toEqual([2, 2]);
    expect(s.shouldJoins).toEqual([false, true]);
  });

  it('orphan FE0E/FE0F is inert', () => {
    expect(runSteps('\uFE0E')[0]).toMatchObject({ cpWidth: 0, shouldJoin: false, state: { clusterWidth: 0, base: 0 } });
    expect(runSteps('\uFE0F')[0]).toMatchObject({ cpWidth: 0, shouldJoin: false, state: { clusterWidth: 0, base: 0 } });
  });

  it('ZWJ causes following base to be treated as decoration', () => {
    const s = summarizeSteps('a\u200D\u2764\uFE0F'); // a + ZWJ + heart + VS16
    expect(s.clusterWidths).toEqual([1, 1, 1, 1]);
  });

  it('VS15 is configurable and does not have to narrow emoji', () => {
    const s = summarizeSteps('\u{1F408}\uFE0E', { ...UC_WIDTH_DEFAULTS, vs15: 2 }); // CAT + VS15

    expect(s.cpWidths).toEqual([2, 0]);
    expect(s.shouldJoins).toEqual([false, true]);
    expect(s.clusterWidths).toEqual([2, 2]); // stays wide
  });

});

// describe('ucWidthStep() grapheme support', () => {
//   it('RI pair 🇩🇪 forms one grapheme-like cluster', () => {
//     const str = '🇩🇪'; // REGIONAL INDICATOR SYMBOL LETTER D + LETTER E, \u{1f1e9}\u{1f1ea}
//     const s = summarizeSteps(str);
//     console.log(str, toCPString(str), s.shouldJoins);
//     expect(s.shouldJoins).toEqual([false, true]);
//   });

//   it('RI run of length 3 🇦🇧🇨 is [🇦🇧][🇨] as grapheme clusters', () => {
//     const str = '🇦🇧🇨'; // \u{1f1e6}\u{1f1e7}\u{1f1e8}
//     const s = summarizeSteps(str);
//     console.log(str, toCPString(str), s.shouldJoins);
//     expect(s.shouldJoins).toEqual([false, true, false]);
//   });

//   it('RI run of length 4 🇦🇧🇨🇩 is [🇦🇧][🇨🇩] as grapheme clusters', () => {
//     const str = '🇦🇧🇨🇩'; // \u{1f1e6}\u{1f1e7}\u{1f1e8}\u{1f1e9}
//     const s = summarizeSteps(str);
//     console.log(str, toCPString(str), s.shouldJoins);
//     expect(s.shouldJoins).toEqual([false, true, false, true]);
//   });

//   it('emoji ZWJ sequence 👩‍❤️‍💋‍👩 forms one cluster (grapheme-like)', () => {
//     const str = '👩‍❤️‍💋‍👩'; // \u{1f469}\u{200d}\u{2764}\u{fe0f}\u{200d}\u{1f48b}\u{200d}\u{1f469}
//     const s = summarizeSteps(str);
//     console.log(str, toCPString(str), s.shouldJoins);
//     expect(s.shouldJoins).toEqual([false, true, true, true, true, true, true, true]);
//   });

//   it('keycap sequence 1️⃣ is one grapheme-like cluster', () => {
//     const str = '1️⃣'; // DIGIT ONE + VS16 + COMBINING ENCLOSING KEYCAP, \u{0031}\u{fe0f}\u{20e3}
//     const s = summarizeSteps(str);
//     console.log(str, toCPString(str), s.shouldJoins);
//     expect(s.shouldJoins).toEqual([false, true, true]);
//   });

//   it('Devanagari consonant + virama + consonant should be one grapheme-like cluster', () => {
//     const str = 'क्‍ष'; // KA + VIRAMA + ZWJ? + KSSA (depending on how you type it), \u{915}\u{94d}\u{200d}\u{937}
//     const s = summarizeSteps(str);
//     console.log(str, toCPString(str), s.shouldJoins);
//     expect(s.shouldJoins).toEqual([false, true, true, true]);
//   });
// });
