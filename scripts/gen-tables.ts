/* eslint-disable no-restricted-properties */

import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { normalizeRanges, subtractRanges } from '../src/range.js';
import type { Range } from '../src/range.js';
import { hexToStr } from '../src/utils.js';

type CPSeq = number[];
type LineParserToRange = (line: string) => Range | null;
type LineParserToSeq = (line: string) => CPSeq | null;
type AcceptFn = (cpField: string, fields: string[], comment: string | null) => boolean;
type LazyRanges = () => Range[];

type SpecBase = {
  name: string;
  url: string;
  comment: string;
  path: string;
  rawCode?: string[];
};

type RangeSpec = SpecBase & {
  kind: 'range';
  parser: LineParserToRange;
  include?: LazyRanges;
  exclude?: LazyRanges;
  generated?: Range[];
};

type SeqSpec = SpecBase & {
  kind: 'seq';
  parser: LineParserToSeq;
};

type FileBucket = {
  path: string;
  lines: string[];
  needsRangeImport: boolean;
};

type Version = {
  ver: string;
  date: string;
  fromReadme: boolean;
};

const UCD_URL =           'https://www.unicode.org/Public/UCD/latest/ucd/UnicodeData.txt';
const EAW_URL =           'https://www.unicode.org/Public/UCD/latest/ucd/EastAsianWidth.txt';
const EMOJI_VS_SEQ_URL =  'https://www.unicode.org/Public/UCD/latest/ucd/emoji/emoji-variation-sequences.txt';
const EMOJI_ZWJ_SEQ_URL = 'https://www.unicode.org/Public/UCD/latest/emoji/emoji-zwj-sequences.txt';
const GRAPHEME_URL =      'https://www.unicode.org/Public/UCD/latest/ucd/auxiliary/GraphemeBreakProperty.txt';
const EMOJI_DATA_URL =    'https://www.unicode.org/Public/UCD/latest/ucd/emoji/emoji-data.txt';
const DERIVED_CORE_URL =  'https://www.unicode.org/Public/UCD/latest/ucd/DerivedCoreProperties.txt';
const BREAK_TEST_URL =    'https://www.unicode.org/Public/UCD/latest/ucd/auxiliary/GraphemeBreakTest.txt';
const README_URL =        'https://www.unicode.org/Public/UCD/latest/ucd/ReadMe.txt';

// versioning
const versionsByUrl = new Map<string, Version>();
const HEADERLESS_URLS = new Set<string>([
  UCD_URL,
]);
let readmeTxt: string | null = null;

const VERSION_PATH = 'src/gen/unicode-version.ts';
const WC_TABLES_PATH = 'src/gen/wc-tables.ts';
const GRAPHEME_TABLES_PATH = 'src/gen/grapheme-tables.ts';

// grapheme (Annex #29 - https://www.unicode.org/reports/tr29/)
const graphemeSpecs: RangeSpec[] = (() => {
  const cr: RangeSpec = {
    name: 'CR',
    kind: 'range',
    url: GRAPHEME_URL,
    parser: (line) => parseLine(line, (_cpField, fields, _comment) => fields[0] === 'CR'),
    comment: 'Grapheme_Cluster_Break=CR',
    path: GRAPHEME_TABLES_PATH,
  };

  const lf: RangeSpec = {
    name: 'LF',
    kind: 'range',
    url: GRAPHEME_URL,
    parser: (line) => parseLine(line, (_cpField, fields, _comment) => fields[0] === 'LF'),
    comment: 'Grapheme_Cluster_Break=LF',
    path: GRAPHEME_TABLES_PATH,
  };

  const control: RangeSpec = {
    name: 'CONTROL',
    kind: 'range',
    url: GRAPHEME_URL,
    parser: (line) => parseLine(line, (_cpField, fields, _comment) => fields[0] === 'Control'),
    comment: 'Grapheme_Cluster_Break=Control',
    path: GRAPHEME_TABLES_PATH,
  };

  const extend: RangeSpec = {
    name: 'EXTEND',
    kind: 'range',
    url: GRAPHEME_URL,
    parser: (line) => parseLine(line, (_cpField, fields, _comment) => fields[0] === 'Extend'),
    comment: 'Grapheme_Cluster_Break=Extend',
    path: GRAPHEME_TABLES_PATH,
  };

  const zwj: RangeSpec = {
    name: 'ZWJ',
    kind: 'range',
    url: GRAPHEME_URL,
    parser: (line) => parseLine(line, (_cpField, fields, _comment) => fields[0] === 'ZWJ'),
    comment: 'Grapheme_Cluster_Break=ZWJ',
    path: GRAPHEME_TABLES_PATH,
  };

  const ri: RangeSpec = {
    name: 'REGIONAL_INDICATOR',
    kind: 'range',
    url: GRAPHEME_URL,
    // Property value in the file is "Regional_Indicator"
    parser: (line) => parseLine(line, (_cpField, fields, _comment) => fields[0] === 'Regional_Indicator'),
    comment: 'Grapheme_Cluster_Break=Regional_Indicator',
    path: GRAPHEME_TABLES_PATH,
  };

  const prepend: RangeSpec = {
    name: 'PREPEND',
    kind: 'range',
    url: GRAPHEME_URL,
    parser: (line) => parseLine(line, (_cpField, fields, _comment) => fields[0] === 'Prepend'),
    comment: 'Grapheme_Cluster_Break=Prepend',
    path: GRAPHEME_TABLES_PATH,
  };

  const spacingMark: RangeSpec = {
    name: 'SPACING_MARK',
    kind: 'range',
    url: GRAPHEME_URL,
    parser: (line) => parseLine(line, (_cpField, fields, _comment) => fields[0] === 'SpacingMark'),
    comment: 'Grapheme_Cluster_Break=SpacingMark',
    path: GRAPHEME_TABLES_PATH,
  };

  const l: RangeSpec = {
    name: 'L',
    kind: 'range',
    url: GRAPHEME_URL,
    parser: (line) => parseLine(line, (_cpField, fields, _comment) => fields[0] === 'L'),
    comment: 'Grapheme_Cluster_Break=L',
    path: GRAPHEME_TABLES_PATH,
  };

  const v: RangeSpec = {
    name: 'V',
    kind: 'range',
    url: GRAPHEME_URL,
    parser: (line) => parseLine(line, (_cpField, fields, _comment) => fields[0] === 'V'),
    comment: 'Grapheme_Cluster_Break=V',
    path: GRAPHEME_TABLES_PATH,
  };

  const t: RangeSpec = {
    name: 'T',
    kind: 'range',
    url: GRAPHEME_URL,
    parser: (line) => parseLine(line, (_cpField, fields, _comment) => fields[0] === 'T'),
    comment: 'Grapheme_Cluster_Break=T',
    path: GRAPHEME_TABLES_PATH,
  };

  const lv: RangeSpec = {
    name: 'LV',
    kind: 'range',
    url: GRAPHEME_URL,
    parser: (line) => parseLine(line, (_cpField, fields, _comment) => fields[0] === 'LV'),
    comment: 'Grapheme_Cluster_Break=LV',
    path: GRAPHEME_TABLES_PATH,
  };

  const lvt: RangeSpec = {
    name: 'LVT',
    kind: 'range',
    url: GRAPHEME_URL,
    parser: (line) => parseLine(line, (_cpField, fields, _comment) => fields[0] === 'LVT'),
    comment: 'Grapheme_Cluster_Break=LVT',
    path: GRAPHEME_TABLES_PATH,
  };

  const extendedPictographic: RangeSpec = {
    name: 'EXTENDED_PICTOGRAPHIC',
    kind: 'range',
    url: EMOJI_DATA_URL,
    parser: (line) =>
      parseLine(
        line,
        (_cpField, fields, _comment) => fields[0] === 'Extended_Pictographic',
      ),
    comment: 'Emoji property Extended_Pictographic (for GB11)',
    path: GRAPHEME_TABLES_PATH,
  };

  const incbConsonant: RangeSpec = {
    name: 'INCB_CONSONANT',
    kind: 'range',
    url: DERIVED_CORE_URL,
    parser: (line) =>
      parseLine(
        line,
        (_cpField, fields, _comment) => fields[0] === 'InCB' && fields[1] === 'Consonant',
      ),
    comment: 'Indic_Conjunct_Break=Consonant (GB9c)',
    path: GRAPHEME_TABLES_PATH,
  };

  const incbExtend: RangeSpec = {
    name: 'INCB_EXTEND',
    kind: 'range',
    url: DERIVED_CORE_URL,
    parser: (line) =>
      parseLine(
        line,
        (_cpField, fields, _comment) => fields[0] === 'InCB' && fields[1] === 'Extend',
      ),
    comment: 'Indic_Conjunct_Break=Extend (GB9c)',
    path: GRAPHEME_TABLES_PATH,
  };

  const incbLinker: RangeSpec = {
    name: 'INCB_LINKER',
    kind: 'range',
    url: DERIVED_CORE_URL,
    parser: (line) =>
      parseLine(
        line,
        (_cpField, fields, _comment) => fields[0] === 'InCB' && fields[1] === 'Linker',
      ),
    comment: 'Indic_Conjunct_Break=Linker (GB9c)',
    path: GRAPHEME_TABLES_PATH,
  };

  return [
    cr, lf, control, extend, zwj, ri, prepend, spacingMark, l, v, t, lv, lvt,
    extendedPictographic,
    incbConsonant, incbExtend, incbLinker,
  ];
})();

// wcwidth (Kuhn/Quast lineage): EAW + zero-width + controls + emoji
const wcSpecs: RangeSpec[] = (() => {
  const control: RangeSpec = {
    name: 'CONTROL_RANGES',
    kind: 'range',
    url: UCD_URL,
    parser: (line) => parseLine(line, (_cpField, fields, _comment) => fields[1] === 'Cc'),
    comment: 'C0/C1 control characters, GC=Cc',
    path: WC_TABLES_PATH,
  };

  const zeroWidth: RangeSpec = {
    name: 'ZERO_WIDTH_RANGES',
    kind: 'range',
    url: UCD_URL,
    parser: (line) => parseLine(line, (_cpField, fields, _comment) =>
      /^(Mn|Me|Mc|Cf|Zl|Zp)$/.test(fields[1]) ||
      (fields[1] === 'Sk' && fields[0].startsWith('EMOJI MODIFIER'))
    ),
    comment: 'Zero-width code points: Me/Mn/Mc/Cf/Zl/Zp + emoji skin-tone modifiers + Hangul Jamo vowels/trails',
    include: () => [
      // Hangul Jamo vowels/trails
      { start: 0x1160, end: 0x11FF },
      { start: 0xD7B0, end: 0xD7FF },
    ],
    exclude: () => [{ start: 0x00AD, end: 0x00AD }], // remove SOFT HYPHEN (U+00AD)
    path: WC_TABLES_PATH,
  };

  const eawWide: RangeSpec = {
    name: 'EAW_WIDE_RANGES',
    kind: 'range',
    url: EAW_URL,
    parser: (line) => parseLine(line, (_cpField, fields, _comment) => /^(W|F)$/.test(fields[0])),
    comment: 'EastAsianWidth Wide (W/F)',
    exclude: () => {
      if (!zeroWidth.generated) throw new Error('zeroWidth.generated is not yet populated');
      return zeroWidth.generated;
    },
    path: WC_TABLES_PATH,
  };

  const eawAmbiguous: RangeSpec = {
    name: 'EAW_AMBIGUOUS_RANGES',
    kind: 'range',
    url: EAW_URL,
    parser: (line) => parseLine(line, (_cpField, fields, _comment) => fields[0] === 'A'),
    comment: 'EastAsianWidth Ambiguous',
    exclude: () => {
      if (!zeroWidth.generated) throw new Error('zeroWidth.generated is not yet populated');
      return zeroWidth.generated;
    },
    path: WC_TABLES_PATH,
  };

  const vs16CanWiden: RangeSpec = {
    name: 'VS16_CAN_WIDEN_RANGES',
    kind: 'range',
    url: EMOJI_VS_SEQ_URL,
    parser: (line) => {
      const seq = parseLine(line, (cpField, _fields, _comment) => cpField.endsWith(' FE0F'), true);
      if (!seq) return null;
      return { start: seq[0], end: seq[0] };
    },
    comment: 'Base code points that participate in emoji presentation sequences (VS16=FE0F)',
    exclude: () => {
      // VS16 emoji should only widen narrow bases, so exclude W/F bases.
      if (!eawWide.generated) throw new Error('eawWide.generated is not yet populated');
      return eawWide.generated;
    },
    path: WC_TABLES_PATH,
  };

  const vs15CanNarrow: RangeSpec = {
    name: 'VS15_CAN_NARROW_RANGES',
    kind: 'range',
    url: EMOJI_VS_SEQ_URL,
    parser: (line) => {
      const seq = parseLine(line, (cpField, _fields, _comment) => cpField.endsWith(' FE0E'), true);
      if (!seq) return null;
      return { start: seq[0], end: seq[0] };
    },
    comment: 'Base code points that participate in text presentation sequences (VS15=FE0E)',
    exclude: () => {
      if (!vs16CanWiden.generated) throw new Error('vs16CanWiden.generated is not yet populated');
      return vs16CanWiden.generated;
    },
    path: WC_TABLES_PATH,
  };

  // Note: order matters, later specs refer to .generated of earlier ones via include/exclude.
  return [control, zeroWidth, eawWide, eawAmbiguous, vs16CanWiden, vs15CanNarrow];
})();

// Grapheme break test sequences use "÷" and "×" to indicate break points
const GB_BREAK = 0x110000;    // ÷
const GB_NOBREAK = 0x110001;  // ×

const testSpecs: SeqSpec[] = (() => {
  const emojiZwjSeq: SeqSpec = {
    name: 'EMOJI_ZWJ_SEQUENCES',
    kind: 'seq',
    url: EMOJI_ZWJ_SEQ_URL,
    parser: (line) => {
      const seq = parseLine(line, (_cpField, _fields, _comment) => true, true);
      return seq;
    },
    comment: 'Emoji ZWJ sequences',
    path: 'test/gen/emoji-zwj-seq.ts',
  };

  const emojiVsSeq: SeqSpec = {
    name: 'EMOJI_VS_SEQUENCES',
    kind: 'seq',
    url: EMOJI_VS_SEQ_URL,
    parser: (line) => {
      const seq = parseLine(line, (_cpField, _fields, _comment) => true, true);
      return seq;
    },
    comment: 'Emoji variation sequences (VS15/VS16)',
    path: 'test/gen/emoji-vs-seq.ts',
  };

  const graphemeBreakTest: SeqSpec = {
    name: 'GRAPHEME_BREAK_TEST',
    kind: 'seq',
    url: BREAK_TEST_URL,
    parser: (line) => {
      const seq = parseLine(line, (_cpField, _fields, _comment) => true, true);
      return seq;
    },
    comment: 'Grapheme Break Test sequences',
    path: 'test/gen/grapheme-break-test.ts',
    rawCode: [
      `export const GB_BREAK = ${hexToStr(GB_BREAK)};    // ÷`,
      `export const GB_NOBREAK = ${hexToStr(GB_NOBREAK)};  // ×`,
      '',
    ],
  };

  return [emojiZwjSeq, emojiVsSeq, graphemeBreakTest];
})();

await main().catch((err) => {
  console.error(err);
  process.exit(1);
});

async function main() {
  const specs = [...wcSpecs, ...testSpecs, ...graphemeSpecs];

  const buckets = new Map<string, FileBucket>();
  const getBucket = (path: string) => {
    if (!buckets.has(path)) {
      buckets.set(path, { path, lines: [], needsRangeImport: false });
    }
    return buckets.get(path)!;
  };

  for (const spec of specs) {
    const b = getBucket(spec.path);
    if (spec.rawCode) b.lines.push(...spec.rawCode);
    const csv = await fetchCsv(spec.url);
    const version = await parseCsvVersion(csv, spec.url);
    versionsByUrl.set(spec.url, version);

    if (spec.kind === 'range') {
      const ranges = parseCsv(csv, spec.parser);

      let adjusted: Range[] = spec.exclude ? subtractRanges(ranges, spec.exclude()) : ranges;
      if (spec.include) adjusted = [...adjusted, ...spec.include()];

      const normRanges = normalizeRanges(adjusted);
      spec.generated = normRanges;

      b.needsRangeImport = true;

      b.lines.push(
        ...formatTsSpec(spec.name, spec.url, normRanges, spec.comment, version),
      );

    } else {
      const seqs = parseSeqCsv(csv, spec.parser);
      b.lines.push(
        ...formatTsSeqSpec(spec.name, spec.url, seqs, spec.comment, version),
      );
    }
  }

  for (const b of buckets.values()) {
    const outPath = resolve(process.cwd(), b.path);
    const header = autoGenHeader();

    const imports: string[] = [];
    if (b.needsRangeImport) {
      const targetPath = resolve(process.cwd(), 'src/range');
      let importFrom = relative(dirname(outPath), targetPath).replace(/\\/g, '/');
      if (!importFrom.startsWith('.')) importFrom = `./${importFrom}`;
      imports.push(`import type { Range } from '${importFrom}.js';`, '');
    }

    writeGenerated(outPath, [...header, ...imports, ...b.lines]);
  }

  // Write unicode-version.ts
  {
    const outPath = resolve(process.cwd(), VERSION_PATH);
    const header = autoGenHeader();

    readmeTxt ??= await fetchCsv(README_URL);
    const release = await parseCsvVersion(readmeTxt, README_URL);

    const releaseLines: string[] = [
      'export const UNICODE_RELEASE = {',
      `  version: '${release.ver}',`,
      `  date: '${release.date}',`,
      '} as const;',
      '',
    ];

    const sourceLines: string[] = [
      'type UnicodeSource = { url: string; ver: string; date: string; fromReadme: boolean; };',
      '',
      'export const UNICODE_SOURCES: UnicodeSource[] = [',
    ];
    const entries = [...versionsByUrl.entries()].sort(([a], [b]) => a.localeCompare(b));
    for (const [url, v] of entries) {
      sourceLines.push(
        '  {',
        `    url: '${url}',`,
        `    ver: '${v.ver}',`,
        `    date: '${v.date}',`,
        `    fromReadme: ${v.fromReadme},`,
        '  },',
      );
    }
    sourceLines.push('];', '');

    writeGenerated(outPath, [...header, ...releaseLines, ...sourceLines]);
  }
}

function autoGenHeader(): string[] {
  return [
    '// Auto-generated file. DO NOT EDIT BY HAND.',
    '// Source: scripts/gen-tables.ts',
    `// gen-date=${new Date().toISOString().slice(0, 10)}`,
    '',
  ];
}

function writeGenerated(outPath: string, lines: string[]) {
  const next = lines.join('\n');

  let prev: string | null = null;
  try { prev = readFileSync(outPath, 'utf-8'); } catch { /* file doesn't exist yet */ }

  const stripGenDate = (s: string) => s.replace(/^\/\/ gen-date=.*\r?\n/m, '');
  const changed = prev === null || stripGenDate(prev) !== stripGenDate(next);

  if (changed) {
    writeFileSync(outPath, next, 'utf-8');
    console.log(`[gen-tables] Wrote ${relative(process.cwd(), outPath)}`);
  } else {
    console.log(`[gen-tables] Unchanged ${relative(process.cwd(), outPath)}`);
  }
}

async function fetchCsv(url: string): Promise<string> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Failed to fetch ${url}: ${res.status} ${res.statusText}`);
  }
  return await res.text();
}

async function parseCsvVersion(csv: string, url: string): Promise<Version> {
  const fromReadme = HEADERLESS_URLS.has(url);
  if (fromReadme) {
    readmeTxt ??= await fetchCsv(README_URL);
    csv = readmeTxt;
  }

  const lines = csv.split(/\r?\n/);

  let date: string | undefined;
  let ver: string | undefined;

  for (let i = 0; i < Math.min(lines.length, 80); i++) {
    const line = lines[i];

    // # DerivedCoreProperties-17.0.0.txt
    const mFileVer = line.match(/^#.*-(\d+\.\d+\.\d+)\.txt\b/);
    if (mFileVer) ver ??= mFileVer[1];

    // # Version: 17.0
    const mVer = line.match(/^#\s*Version:\s*(\d+\.\d+(?:\.\d+)?)\b/);
    if (mVer) ver ??= mVer[1];

    // readme version "Version 17.0.0 of the Unicode Standard"
    const rVer = line.match(/\bVersion\s+(\d+\.\d+\.\d+)\s+of the Unicode Standard/);
    if (rVer) ver = rVer[1];

    // # Date: ...
    const mDate = line.match(/^#\s*Date:\s*(.+)\s*$/);
    if (mDate) date ??= mDate[1];

    // Stop early once we have a version and (optionally) date
    if (ver && date) break;
  }

  if (!ver) throw new Error(`Could not parse version from header for ${url}`);
  if (!date) throw new Error(`Could not parse date from header for ${url}`);

  return { ver, date, fromReadme };
}

function parseCsv(csv: string, parseLine?: LineParserToRange): Range[] {
  if (!parseLine) return [];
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

function formatVersion(m: Version): string {
  return `Unicode ${m.ver} (${m.date})${m.fromReadme ? ' -- via ReadMe' : ''}`;
}

function formatTsSpec(name: string, url: string, ranges: Range[], comment: string, version: Version): string[] {
  const out: string[] = [];

  const cpCount = ranges.reduce((sum, r) => sum + (r.end - r.start + 1), 0);
  out.push(
    `// ${comment} [ranges=${ranges.length}; codePoints=${cpCount}]`,
    `// ${url}`,
    `// ${formatVersion(version)}`,
  );

  out.push(`export const ${name}: Range[] = [`);
  for (const { start, end } of ranges) {
    const sHex = hexToStr(start);
    const eHex = hexToStr(end);
    out.push(`  { start: ${sHex}, end: ${eHex} },`);
  }
  out.push('] as const;');
  out.push('');

  return out;
}

function formatTsSeqSpec(name: string, url: string, seqs: CPSeq[], comment: string, version: Version): string[] {
  const out: string[] = [];

  out.push(
    `// ${comment} [sequences=${seqs.length}]`,
    `// ${url}`,
    `// ${formatVersion(version)}`,
  );

  out.push(`export const ${name}: number[][] = [`);
  for (const seq of seqs) {
    out.push(`  [${seq.map((x) => hexToStr(x)).join(', ')}],`);
  }
  out.push('] as const;');
  out.push('');

  return out;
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
    const seq = cpField.split(/\s+/).filter(Boolean).map((cp) => {
      if (cp === '÷') return GB_BREAK;
      else if (cp === '×') return GB_NOBREAK;
      else return parseInt(cp, 16);
    });
    return seq;
  }

  // single cp
  if (outIsSeq) throw new Error(`Expected sequence, got single code point in line:\n  "${line}"`);
  const cp = parseInt(cpField, 16);
  return { start: cp, end: cp };
}
