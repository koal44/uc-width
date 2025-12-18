/* eslint-disable no-restricted-properties */

import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { normalizeRanges, subtractRanges } from '../src/range';
import type { Range } from '../src/range';
import { hexToStr } from '../src/utils';

type CPSeq = number[];
type LineParserToRange = (line: string) => Range | null;
type LineParserToSeq = (line: string) => CPSeq | null;
type AcceptFn = (cpField: string, fields: string[], comment: string | null) => boolean;
type LazyRanges = () => Range[];

type TableSpec = {
  url: string;
  parser: LineParserToRange;
  name: string;
  comment: string;
  include?: LazyRanges;
  exclude?: LazyRanges;
  generated?: Range[];
};

type TestSpec = {
  url: string;
  parser: LineParserToSeq;
  name: string;
  comment: string;
  path: string;
};

const UCD_URL = 'https://www.unicode.org/Public/UCD/latest/ucd/UnicodeData.txt';
const EAW_URL = 'https://www.unicode.org/Public/UCD/latest/ucd/EastAsianWidth.txt';
const EMOJI_VS_SEQ_URL = 'https://www.unicode.org/Public/UCD/latest/ucd/emoji/emoji-variation-sequences.txt';
const EMOJI_ZWJ_SEQ_URL = 'https://www.unicode.org/Public/UCD/latest/emoji/emoji-zwj-sequences.txt';

const OUT_TABLES_PATH = 'src/gen/uc-tables.ts';

// Note: order matters, later specs refer to .generated of earlier ones via include/exclude.
const tableSpecs: Record<string, TableSpec> = {
  control: {
    url: UCD_URL,
    parser: (line) => parseLine(line, (_cpField, fields, _comment) => fields[1] === 'Cc'),
    name: 'CONTROL_RANGES',
    comment: 'C0/C1 control characters, GC=Cc',
  },

  zwMarks: {
    url: UCD_URL,
    parser: (line) => parseLine( line, (_cpField, fields, _comment) =>
      /^(Mn|Me|Mc|Cf|Zl|Zp)$/.test(fields[1]) ||
      (fields[1] === 'Sk' && fields[0].startsWith('EMOJI MODIFIER'))
    ),
    name: 'ZW_MARK_RANGES',
    comment: 'Zero-width code points: Me/Mn/Mc/Cf/Zl/Zp + emoji skin-tone modifiers + Hangul Jamo vowels/trails',
    include: () => [
      // Hangul Jamo vowels/trails
      { start: 0x1160, end: 0x11FF },
      { start: 0xD7B0, end: 0xD7FF },
    ],
    exclude: () => [{ start: 0x00AD, end: 0x00AD }], // remove SOFT HYPHEN (U+00AD)
  },

  eawWideFull: {
    url: EAW_URL,
    parser: (line) => parseLine(line, (_cpField, fields, _comment) => /^(W|F)$/.test(fields[0])),
    name: 'EAW_WIDE_FULL_RANGES',
    comment: 'EastAsianWidth Wide/Fullwidth',
    exclude: () => {
      if (!tableSpecs.zwMarks.generated) throw new Error('zwMarks.generated is not yet populated');
      return tableSpecs.zwMarks.generated;
    },
  },

  eawAmb: {
    url: EAW_URL,
    parser: (line) => parseLine(line, (_cpField, fields, _comment) => fields[0] === 'A'),
    name: 'EAW_AMBIGUOUS_RANGES',
    comment: 'EastAsianWidth Ambiguous',
    exclude: () => {
      if (!tableSpecs.zwMarks.generated) throw new Error('zwMarks.generated is not yet populated');
      return tableSpecs.zwMarks.generated;
    },
  },

  emojiVS16: {
    url: EMOJI_VS_SEQ_URL,
    parser: (line) => {
      const seq = parseLine(line, (cpField, _fields, _comment) => cpField.endsWith(' FE0F'), true);
      if (!seq) return null;
      return { start: seq[0], end: seq[0] };
    },
    name: 'EMOJI_V16_RANGES',
    comment: 'Base code points that participate in emoji presentation sequences (VS16=FE0F)',
    exclude: () => {
      // VS16 emoji should only widen narrow bases, so exclude W/F bases.
      if (!tableSpecs.eawWideFull.generated) throw new Error('eawWideFull.generated is not yet populated');
      return tableSpecs.eawWideFull.generated;
    },
  },

  emojiVS15: {
    url: EMOJI_VS_SEQ_URL,
    parser: (line) => {
      const seq = parseLine(line, (cpField, _fields, _comment) => cpField.endsWith(' FE0E'), true);
      if (!seq) return null;
      return { start: seq[0], end: seq[0] };
    },
    name: 'EMOJI_V15_RANGES',
    comment: 'Base code points that participate in text presentation sequences (VS15=FE0E)',
    exclude: () => {
      if (!tableSpecs.emojiVS16.generated) throw new Error('emojiVS16.generated is not yet populated');
      return tableSpecs.emojiVS16.generated;
    },
  },
};

const testSpecs: Record<string, TestSpec> = {
  emojiZwjSeq: {
    url: EMOJI_ZWJ_SEQ_URL,
    parser: (line) => {
      const seq = parseLine(line, (_cpField, _fields, _comment) => true, true);
      return seq;
    },
    name: 'EMOJI_ZWJ_SEQ_RANGES',
    comment: 'Emoji ZWJ sequences',
    path: 'test/gen/emoji-zwj-seq.ts',
  },
  emojiVs16Seq: {
    url: EMOJI_VS_SEQ_URL,
    parser: (line) => {
      const seq = parseLine(line, (_cpField, _fields, _comment) => true, true);
      return seq;
    },
    name: 'EMOJI_VS16_SEQUENCES',
    comment: 'Emoji Variation16 sequences',
    path: 'test/gen/emoji-vs16-seq.ts',
  },
};

await main().catch((err) => {
  console.error(err);
  process.exit(1);
});

async function main() {
  await genSpecs();
  await genTestSpecs();
}

async function genSpecs() {
  const out: string[] = [];
  out.push(
    '// Auto-generated file. DO NOT EDIT BY HAND.',
    '// Source: scripts/gen-uc-tables.ts',
    `// gen-date=${new Date().toISOString().slice(0, 10)}`,
    '',
    `import type { Range } from '../range';`,
    '',
  );

  for (const entry of Object.values(tableSpecs)) {
    const csv = await fetchCsv(entry.url);
    const ranges = parseCsv(csv, entry.parser);

    let adjusted: Range[] = entry.exclude ? subtractRanges(ranges, entry.exclude()) : ranges;
    if (entry.include) adjusted = [...adjusted, ...entry.include()];

    const normRanges = normalizeRanges(adjusted);
    entry.generated = normRanges;

    out.push(
      formatTsSpec(entry.name, entry.url, normRanges, entry.comment)
    );
  }

  const outPath = resolve(process.cwd(), OUT_TABLES_PATH);
  writeFileSync(outPath, out.join('\n'), { encoding: 'utf-8' });
  console.log(`[gen-uc-tables] Wrote ${outPath}`);
}

async function genTestSpecs() {
  for (const entry of Object.values(testSpecs)) {
    const out: string[] = [];
    out.push(
      '// Auto-generated file. DO NOT EDIT BY HAND.',
      '// Source: scripts/gen-uc-tables.ts',
      `// gen-date=${new Date().toISOString().slice(0, 10)}`,
      '',
    );

    const csv = await fetchCsv(entry.url);
    const seqs = parseSeqCsv(csv, entry.parser);
    out.push(
      formatTsSeqSpec(entry.name, entry.url, seqs, entry.comment),
    );

    const outPath = resolve(process.cwd(), entry.path);
    writeFileSync(outPath, out.join('\n'), { encoding: 'utf-8' });
    console.log(`[gen-uc-tables] Wrote ${outPath}`);
  }
}

async function fetchCsv(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch ${url}: ${res.status} ${res.statusText}`);
  }
  return await res.text();
}

function parseCsv(csv: string, parseLine: LineParserToRange): Range[] {
  const ranges: Range[] = [];

  for (const rawLine of csv.split(/\r?\n/)) {
    const parsed = parseLine(rawLine);
    if (!parsed) continue;

    // if we ever actually need to support First/Last ranges, this will be where we learn about it
    if (rawLine.includes('First>') || rawLine.includes('Last>')) {
      throw new Error(`Encountered 'First'/'Last' range marker in line:\n  "${rawLine}"`);
    }

    ranges.push(parsed);
  }

  return ranges;
}

function parseSeqCsv(csv: string, parseLine: LineParserToSeq): CPSeq[] {
  const seqs: CPSeq[] = [];
  for (const rawLine of csv.split(/\r?\n/)) {
    const parsed = parseLine(rawLine);
    if (!parsed) continue;
    seqs.push(parsed);
  }
  return seqs;
}

function formatTsSpec(name: string, url: string, ranges: Range[], comment: string): string {
  const out: string[] = [];

  const cpCount = ranges.reduce((sum, r) => sum + (r.end - r.start + 1), 0);
  out.push(
    `// ${comment} [ranges=${ranges.length}; codePoints=${cpCount}]`,
    `// ${url}`,
  );

  out.push(`export const ${name}: Range[] = [`);
  for (const { start, end } of ranges) {
    const sHex = hexToStr(start);
    const eHex = hexToStr(end);
    out.push(`  { start: ${sHex}, end: ${eHex} },`);
  }
  out.push('] as const;');
  out.push('');

  return out.join('\n');
}

function formatTsSeqSpec(name: string, url: string, seqs: CPSeq[], comment: string): string {
  const out: string[] = [];

  out.push(
    `// ${comment} [sequences=${seqs.length}]`,
    `// ${url}`,
  );

  out.push(`export const ${name}: number[][] = [`);
  for (const seq of seqs) {
    out.push(`  [${seq.map((x) => hexToStr(x)).join(', ')}],`);
  }
  out.push('] as const;');
  out.push('');

  return out.join('\n');
}

function parseLine(line: string, accept: AcceptFn): Range | null;
function parseLine(line: string, accept: AcceptFn, outIsSeq: false): Range | null;
function parseLine(line: string, accept: AcceptFn, outIsSeq: true): CPSeq | null;
function parseLine(line: string, accept: AcceptFn, outIsSeq = false): Range | CPSeq | null {
  const commentMark = line.indexOf('#');
  const comment = commentMark === -1 ? null : line.slice(commentMark + 1).trim();
  const content = (commentMark === -1 ? line : line.slice(0, commentMark)).trim();
  if (!content) return null;  // blank or pure comment

  const parts = content.split(';').map((part) => part.trim());
  if (!parts[0]) return null;  // no cp field at all, nothing we can do

  const cpField = parts[0];  // "3400..4DBF" or "00A1"
  const fields = parts.slice(1);  // ["W"], ["A"], ["Name", "Mn"], etc.

  if (!accept(cpField, fields, comment)) return null;

  if (cpField.includes('..')) {
    if (outIsSeq) throw new Error(`Expected sequence, got range in line:\n  "${line}"`);
    const [a, b] = cpField.split('..');
    return { start: parseInt(a, 16), end: parseInt(b, 16) };
  }

  if (cpField.includes(' ')) {
    if (!outIsSeq) throw new Error(`Expected range, got sequence in line:\n  "${line}"`);
    const seq = cpField.split(/\s+/).filter(Boolean).map((cp) => parseInt(cp, 16));
    return seq;
  }

  // single cp
  if (outIsSeq) throw new Error(`Expected sequence, got single code point in line:\n  "${line}"`);
  const cp = parseInt(cpField, 16);
  return { start: cp, end: cp };
}
