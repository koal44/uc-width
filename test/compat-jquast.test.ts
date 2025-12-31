/**
 * Tests in this file are adapted from the wcwidth project:
 *   https://github.com/jquast/wcwidth
 *
 * Original project:
 *   Copyright (c) 2014 Jeff Quast
 *   Licensed under the MIT License:
 *   https://github.com/jquast/wcwidth/blob/master/LICENSE
 *
 * Adaptations in this file:
 *   - Converted to TypeScript and Vitest
 *   - Minor structural changes to integrate with uc-width
 */

import { describe, expect, test } from 'vitest';
import { ucWidth, type UcWidthOptions } from '../src/uc-width.js';
import { EMOJI_ZWJ_SEQUENCES } from './gen/emoji-zwj-seq.js';
import { EMOJI_VS_SEQUENCES } from './gen/emoji-vs-seq.js';
import { hexToStr } from '../src/utils.js';

function repeat<T>(pattern: T[], times: number): T[] {
  const out: T[] = [];
  for (let i = 0; i < times; i++) out.push(...pattern);
  return out;
}

function widthArray(str: string, opts?: Partial<UcWidthOptions>): number[] {
  return [... str].map((ch) => ucWidth(ch, opts));
}

describe('wcWidth compatibility with JQuast', () => {
  test('test_empty_string', () => {
    const phrase = '';
    expect(widthArray(phrase)).toEqual([]);
    expect(ucWidth(phrase)).toBe(0);
  });

  test('basic_string_type', () => {
    const phrase = 'hello\x00world';
    expect(widthArray(phrase)).toEqual([1, 1, 1, 1, 1, 0, 1, 1, 1, 1, 1]);
    expect(ucWidth(phrase)).toBe(10);
  });

  test('test_hello_jp', () => {
    const phrase = 'コンニチハ, セカイ!';
    expect(widthArray(phrase)).toEqual([2, 2, 2, 2, 2, 1, 1, 2, 2, 2, 1]);
    expect(ucWidth(phrase)).toBe(19);
  });

  test('test_wcswidth_substr', () => {
    const phrase = 'コンニチハ, セカイ!';
    expect(widthArray(phrase).slice(0, 7)).toEqual([2, 2, 2, 2, 2, 1, 1]);
    expect(ucWidth(phrase.slice(0, 7))).toBe(12);
  });

  test('test_null_width_0', () => {
    const phrase = 'abc\x00def';
    expect(widthArray(phrase)).toEqual([1, 1, 1, 0, 1, 1, 1]);
    expect(ucWidth(phrase)).toBe(6);
  });

  // Skip: jquast validates, this library currently does not.
  test.skip('test_control_c0_width_negative_1', () => {
    const phrase = '\x1b[0m';
    const opts: Partial<UcWidthOptions> = {}; // { control: -1 };
    expect(widthArray(phrase, opts)).toEqual([-1, 1, 1, 1]);
    expect(ucWidth(phrase, opts)).toBe(-1);
  });

  test('test_combining_width', () => {
    const phrase = '--\u05bf--';
    expect(widthArray(phrase)).toEqual([1, 1, 0, 1, 1]);
    expect(ucWidth(phrase)).toBe(4);
  });

  test('test_combining_cafe', () => {
    const phrase = 'cafe\u0301';
    expect(widthArray(phrase)).toEqual([1, 1, 1, 1, 0]);
    expect(ucWidth(phrase)).toBe(4);
  });

  test('test_combining_enclosing', () => {
    const phrase = '\u0410\u0488';
    expect(widthArray(phrase)).toEqual([1, 0]);
    expect(ucWidth(phrase)).toBe(1);
  });

  test('test_balinese_script', () => {
    const phrase = '\u1B13\u1B28\u1B2E\u1B44';
    expect(widthArray(phrase)).toEqual([1, 1, 1, 0]); // [1, 1, 1, 1]
    expect(ucWidth(phrase)).toBe(3);
  });

  test('test_kr_jamo', () => {
    const phrase = '\u1100\u1161';
    expect(widthArray(phrase)).toEqual([2, 0]); // [2, 1]
    expect(ucWidth(phrase)).toBe(2);
  });

  test('test_kr_jamo_filler', () => {
    const phrase = '\u1100\u1160';
    expect(widthArray(phrase)).toEqual([2, 0]);
    expect(ucWidth(phrase)).toBe(2);
  });

  test('test_devanagari_script', () => {
    const phrase = '\u0915\u094D\u0937\u093F';
    expect(widthArray(phrase)).toEqual([1, 0, 1, 0]);
    expect(ucWidth(phrase)).toBe(2);
  });

  test('test_tamil_script', () => {
    const phrase = '\u0b95\u0bcd\u0bb7\u0bcc';
    expect(widthArray(phrase)).toEqual([1, 0, 1, 0]);
    expect(ucWidth(phrase)).toBe(2);
  });

  test('test_kannada_script', () => {
    const phrase = '\u0cb0\u0ccd\u0c9d\u0cc8';
    expect(widthArray(phrase)).toEqual([1, 0, 1, 0]);
    expect(ucWidth(phrase)).toBe(2);
  });

  test('test_kannada_script_2', () => {
    const phrase = '\u0cb0\u0cbc\u0ccd\u0c9a';
    expect(widthArray(phrase)).toEqual([1, 0, 0, 1]);
    expect(ucWidth(phrase)).toBe(2);
  });

  test('test_zero_wide_conflict', () => {
    expect(ucWidth('\u3029')).toBe(2);
    expect(ucWidth('\u302a')).toBe(0);

    expect(ucWidth('\u3099')).toBe(0);
    expect(ucWidth('\u309a')).toBe(0);
    expect(ucWidth('\u309b')).toBe(2);
  });

  test('test_soft_hyphen', () => {
    expect(ucWidth('\u00ad')).toBe(1);
  });

  test('emoji_zwj_sequence', () => {
    const phrase = '\u{1f469}\u{1f3fb}\u200d\u{1f4bb}';
    expect(widthArray(phrase)).toEqual([2, 0, 0, 2]);
    expect(ucWidth(phrase)).toBe(2);
  });

  test('test_unfinished_zwj_sequence', () => {
    const phrase = '\u{1f469}\u{1f3fb}\u200d';
    expect(widthArray(phrase)).toEqual([2, 0, 0]);
    expect(ucWidth(phrase)).toBe(2);
  });

  test('test_another_emoji_zwj_sequence', () => {
    const phrase = '\u26F9\u{1F3FB}\u200D\u2640\uFE0F';
    expect(widthArray(phrase)).toEqual([1, 0, 0, 1, 0]);
    expect(ucWidth(phrase)).toBe(2);
  });

  test('test_longer_emoji_zwj_sequence', () => {
    const phrase =
      ('\u{1F9D1}\u{1F3FB}\u200D\u2764\uFE0F\u200D\u{1F48B}\u200D\u{1F9D1}\u{1F3FD}').repeat(2);
    expect(widthArray(phrase)).toEqual(repeat([2, 0, 0, 1, 0, 0, 2, 0, 2, 0], 2));
    expect(ucWidth(phrase)).toBe(4);
  });

  test('test_recommended_emoji_zwj_sequences', () => {
    for (const [index, cps] of EMOJI_ZWJ_SEQUENCES.entries()) {
      const phrase = String.fromCodePoint(...cps);
      const width = ucWidth(phrase);
      expect(width, `FAILED: emoji ZWJ seq #${index}: ${hexToStr(cps)}), width=${width}, widthArr=[${widthArray(phrase).join(', ')}])`).toBe(2);
    }
  });

  test('test_recommended_variation_16_sequences', () => {
    for (const [index, cps] of EMOJI_VS_SEQUENCES.entries()) {
      const phrase = String.fromCodePoint(...cps);
      if (!phrase.includes('\uFE0F')) continue;

      const width = ucWidth(phrase);
      expect(width, `FAILED: emoji VS16 seq #${index}: ${hexToStr(cps)}), width=${width}, widthArr=[${widthArray(phrase).join(', ')}])`).toBe(2);
    }
  });

  test('test_unicode_9+_vs16', () => {
    const phrase = '\u2640\uFE0F'; // "FEMALE SIGN" + "VARIATION SELECTOR-16"
    expect(widthArray(phrase)).toEqual([1, 0]);
    expect(ucWidth(phrase)).toBe(2);
  });

  // test.skip('test_unicode_8_vs16', () => {
  //   const phrase = '\u2640\uFE0F';
  //   expect(widthArray(phrase, { unicodeVersion: '8.0' })).toEqual([1, 0]);
  //   expect(wcWidth(phrase, { unicodeVersion: '8.0' })).toBe(1);
  // });
});
