import { createHash } from 'node:crypto';
import {
  describe,
  expect,
  it
} from 'vitest';

import type { PerformanceVaultProse } from './performance-vault.ts';

import {
  generatePerformanceVault,
  PERFORMANCE_VAULT_PLANTED_CJK_TERMS,
  PERFORMANCE_VAULT_PLANTED_TERMS,
  PERFORMANCE_VAULT_VOCABULARY_SIZE
} from './performance-vault.ts';

const SMALL_OPTIONS = { deletionCount: 2, linkerCount: 3, mentionCount: 4, mentionInterval: 2, noteCount: 20, totalBytes: 10_000 };

// Case-folded character trigrams across whole notes, spaces included, as a trigram index reads them.
function countTrigrams(files: Record<string, string>): number {
  const trigrams = new Set<string>();
  for (const text of Object.values(files)) {
    const folded = text.toLowerCase();
    for (let index = 2; index < folded.length; index++) {
      trigrams.add(folded.slice(index - 2, index + 1));
    }
  }
  return trigrams.size;
}

function fingerprint(files: Record<string, string>): string {
  const hash = createHash('sha256');
  for (const [path, text] of Object.entries(files)) {
    hash.update(path).update('\0').update(text).update('\0');
  }
  return hash.digest('hex');
}

/*
 * Generating a corpus is pure CPU work that scales with its size: the default corpus and the 12,000-note varied one
 * take one to two seconds on an idle machine, and well past vitest's 5 s default on one capped worker under bulk load
 * (5.4 s measured alone with `VITEST_MAX_WORKERS=1` on 2026-11-04). The budget is for that, not for a slow assertion.
 */
const GENERATION_TIMEOUT_IN_MILLISECONDS = 60_000;
const IDEOGRAPHIC_FULL_STOP = '\u{3002}';

describe('generatePerformanceVault', { timeout: GENERATION_TIMEOUT_IN_MILLISECONDS }, () => {
  it('preserves configurable link, unlinked mention and identical deletion scenarios', () => {
    const files = generatePerformanceVault(SMALL_OPTIONS);
    expect(Object.keys(files)).toHaveLength(20);
    expect(files['target.md']).toBe('');
    expect(files['links/link-2.md']).toBe('[[target]]\n');
    expect(files['mentions/note-0.md']).toContain('about the target');
    expect(files['mentions/note-1.md']).not.toContain('target');
    expect(files['mentions/note-2.md']).toContain('about the target');
    expect(files['to-delete-a/del-1.md']).toBe('[[delete-target]]\n');
    expect(files['to-delete-b/del-1.md']).toBe(files['to-delete-a/del-1.md']);
    expect(Object.values(files).reduce((sum, text) => sum + Buffer.byteLength(text), 0)).toBe(10_000);
  });

  it('generates exactly 37,000 notes and 110 decimal MB deterministically', () => {
    const files = generatePerformanceVault();
    expect(Object.keys(files)).toHaveLength(37_000);
    expect(Object.values(files).reduce((sum, text) => sum + Buffer.byteLength(text), 0)).toBe(110_000_000);
    const first = fingerprint(files);
    expect(fingerprint(generatePerformanceVault())).toBe(first);
    // The corpus 7.1.0 shipped: the default must not drift, or measurements stop being comparable across versions.
    expect(first).toBe('8508851ffe3dc4557493811af93c4b812b3878d72e64cb20b8b2bd5b14dea5f1');
    expect(fingerprint(generatePerformanceVault({ prose: 'repeated', proseSeed: 42, rareTokenShare: 0.5 }))).toBe(first);
  });

  it('reproduces the varied corpus of 7.2.0 when rare tokens are off', () => {
    expect(fingerprint(generatePerformanceVault({ ...SMALL_OPTIONS, prose: 'varied', rareTokenShare: 0 })))
      .toBe('c654249f9ccd8653f0ae904c99c288a1c6ec1fd4c668cbe158a92c5a0a6bbff6');
  });

  it('adds a long tail of rare trigrams through id-like tokens and frequency-weighted words', () => {
    const options = { ...SMALL_OPTIONS, noteCount: 2000, prose: 'varied', totalBytes: 1_000_000 } as const;
    const withoutTail = countTrigrams(generatePerformanceVault({ ...options, rareTokenShare: 0 }));
    const files = generatePerformanceVault(options);
    expect(countTrigrams(files)).toBeGreaterThan(withoutTail * 2);
    const tokens = Object.entries(files).filter(([path]) => path.startsWith('big/')).flatMap(([, text]) => text.split(/[\s.]+/u));
    expect(tokens.some((token) => /^\d[\da-f]{6,11}$/u.test(token))).toBe(true);
    expect(tokens.some((token) => /^\d{4}-\d{2}-\d{2}$/u.test(token))).toBe(true);
    expect(tokens.some((token) => /^[\da-z]+(?:[-_][\da-z]+)+$/u.test(token))).toBe(true);
    expect(tokens.filter((token) => token.includes('q')).every((token) => /^zq\d+x$/u.test(token))).toBe(true);
  });

  it('generates varied prose with realistic term diversity', () => {
    // Large enough to plant every term and draw most of both vocabularies, small enough for an instrumented run.
    const options = { ...SMALL_OPTIONS, noteCount: 12_000, prose: 'varied', rareTokenShare: 0, totalBytes: 3_000_000 } as const;
    const files = generatePerformanceVault(options);
    expect(fingerprint(generatePerformanceVault(options))).toBe(fingerprint(files));
    const filler = Object.entries(files).filter(([path]) => path.startsWith('big/'));
    const terms = new Set<string>();
    for (const [, text] of filler) {
      for (const term of text.toLowerCase().split(/[\s.]+/u)) {
        if (term) {
          terms.add(term);
        }
      }
    }
    expect(terms.size).toBeGreaterThan(PERFORMANCE_VAULT_VOCABULARY_SIZE);
    expect(terms.size).toBeLessThanOrEqual(2 * PERFORMANCE_VAULT_VOCABULARY_SIZE + PERFORMANCE_VAULT_PLANTED_TERMS.length);
    for (const { interval, term } of PERFORMANCE_VAULT_PLANTED_TERMS) {
      expect(filler.filter(([, text]) => text.split(' ').includes(term))).toHaveLength(Math.ceil(filler.length / interval));
    }
  });

  it('keeps fixtures and byte totals while the seed changes only varied filler notes', () => {
    const repeated = generatePerformanceVault(SMALL_OPTIONS);
    const first = generatePerformanceVault({ ...SMALL_OPTIONS, prose: 'varied' });
    const second = generatePerformanceVault({ ...SMALL_OPTIONS, prose: 'varied', proseSeed: Number.MAX_SAFE_INTEGER });
    for (const files of [first, second]) {
      expect(Object.keys(files)).toEqual(Object.keys(repeated));
      expect(Object.values(files).reduce((sum, text) => sum + Buffer.byteLength(text), 0)).toBe(10_000);
      for (const [path, text] of Object.entries(files)) {
        if (!path.startsWith('big/')) {
          expect(text).toBe(repeated[path]);
        }
      }
    }
    expect(fingerprint(second)).not.toBe(fingerprint(first));
    expect(first['big/dir-0/file-0.md']).toMatch(/^\p{Lu}\p{Ll}* zq10x zq100x zq1000x zq10000x /u);
    expect(first['big/dir-0/file-1.md']).not.toContain('zq');
  });

  it.each([0, 1])('writes varied filler notes in the requested language for Cyrillic share %s', (cyrillicShare) => {
    const files = generatePerformanceVault({ ...SMALL_OPTIONS, cyrillicShare, prose: 'varied' });
    const filler = Object.entries(files).filter(([path]) => path.startsWith('big/'));
    for (const [, text] of filler) {
      // Planted terms and id-like tokens (each holds a digit, `-` or `_`) are ASCII in either language.
      const words = text.split(/[\s.]+/u).filter((token) => token !== '' && !/[\d_-]/u.test(token));
      expect(words.length).toBeGreaterThan(0);
      expect(words.every((word) => /\p{Script=Cyrillic}/u.test(word) === (cyrillicShare === 1))).toBe(true);
    }
  });

  it.each([0, 0.5, 1])('uses the requested Cyrillic share %s without changing byte totals', (cyrillicShare) => {
    const files = generatePerformanceVault({ ...SMALL_OPTIONS, cyrillicShare });
    const filler = Object.entries(files).filter(([path]) => path.startsWith('big/'));
    expect(filler.filter(([, text]) => /\p{Script=Cyrillic}/u.test(text))).toHaveLength(Math.floor(filler.length * cyrillicShare));
    expect(Object.values(files).reduce((sum, text) => sum + Buffer.byteLength(text), 0)).toBe(10_000);
  });

  it.each([0, 0.3, 0.75])('uses the requested CJK share %s for repeated prose without changing byte totals', (cjkShare) => {
    const files = generatePerformanceVault({ ...SMALL_OPTIONS, cjkShare });
    const filler = Object.entries(files).filter(([path]) => path.startsWith('big/'));
    const cjkCount = Math.floor(filler.length * cjkShare);
    const cyrillicCount = Math.floor(filler.length * 0.25);
    expect(filler.filter(([, text]) => /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Hangul}]/u.test(text))).toHaveLength(cjkCount);
    expect(filler.filter(([, text]) => /\p{Script=Cyrillic}/u.test(text))).toHaveLength(cyrillicCount);
    const cjkTexts = filler.slice(cyrillicCount, cyrillicCount + cjkCount).map(([, text]) => text);
    for (const [cjkIndex, text] of cjkTexts.entries()) {
      const script = [/\p{Script=Han}/u, /\p{Script=Hiragana}/u, /\p{Script=Hangul}/u][cjkIndex % 3];
      expect(text).toMatch(script ?? /^$/u);
    }
    expect(Object.values(files).reduce((sum, text) => sum + Buffer.byteLength(text), 0)).toBe(10_000);
  });

  it('leaves every corpus unchanged at a zero CJK share', () => {
    expect(fingerprint(generatePerformanceVault({ ...SMALL_OPTIONS, cjkShare: 0, prose: 'varied', rareTokenShare: 0 })))
      .toBe('c654249f9ccd8653f0ae904c99c288a1c6ec1fd4c668cbe158a92c5a0a6bbff6');
  });

  it('writes varied CJK prose with planted one- and two-character terms at their intervals', () => {
    const options = { ...SMALL_OPTIONS, cjkShare: 0.5, cyrillicShare: 0.25, noteCount: 12_000, prose: 'varied', totalBytes: 3_000_000 } as const;
    const files = generatePerformanceVault(options);
    expect(fingerprint(generatePerformanceVault(options))).toBe(fingerprint(files));
    expect(Object.values(files).reduce((sum, text) => sum + Buffer.byteLength(text), 0)).toBe(3_000_000);
    const filler = Object.entries(files).filter(([path]) => path.startsWith('big/')).map(([, text]) => text);
    const cyrillicCount = Math.floor(filler.length * 0.25);
    const cjk = filler.slice(cyrillicCount, cyrillicCount + Math.floor(filler.length * 0.5));
    const [chinese, japanese, korean] = [0, 1, 2].map((offset) => cjk.filter((_, index) => index % 3 === offset));
    // Chinese and Japanese have no spaces between words: sentences end on the ideographic full stop, and only ASCII tokens are set off.
    for (const text of [...(chinese ?? []), ...(japanese ?? [])]) {
      expect(text).toContain(IDEOGRAPHIC_FULL_STOP);
      expect(text.trimEnd().split(' ').filter(Boolean).every((part) => /^[\u{21}-\u{7E}]+$/u.test(part) || !/[\u{21}-\u{7E}]/u.test(part))).toBe(true);
    }
    expect(chinese?.every((text) => /\p{Script=Han}/u.test(text))).toBe(true);
    expect(japanese?.every((text) => /[\p{Script=Hiragana}\p{Script=Katakana}]/u.test(text) && !/\p{Script=Han}/u.test(text.replaceAll(/[\u{3400}-\u{4DBF}]/gu, '')))).toBe(true);
    expect(korean?.every((text) => /\p{Script=Hangul}+ \p{Script=Hangul}+/u.test(text))).toBe(true);
    for (const { interval, term } of PERFORMANCE_VAULT_PLANTED_CJK_TERMS) {
      const holders = cjk.filter((text) => text.includes(term));
      expect(holders).toHaveLength(Math.ceil(cjk.length / interval));
      expect(holders.every((text) => text.split(term).length === 2)).toBe(true);
      expect([...filler.slice(0, cyrillicCount), ...filler.slice(cyrillicCount + cjk.length)].some((text) => text.includes(term))).toBe(false);
    }
    // The Latin planted terms keep their frequency across the whole filler, CJK notes included.
    for (const { interval, term } of PERFORMANCE_VAULT_PLANTED_TERMS) {
      expect(filler.filter((text) => text.split(' ').includes(term))).toHaveLength(Math.ceil(filler.length / interval));
    }
  });

  it('supports no scenario notes and creates deterministic directory boundaries', () => {
    const files = generatePerformanceVault({ deletionCount: 0, filesPerFolder: 1, linkerCount: 0, mentionCount: 0, noteCount: 4, totalBytes: 1001 });
    expect(Object.keys(files)).toEqual(['delete-target.md', 'target.md', 'big/dir-0/file-0.md', 'big/dir-1/file-0.md']);
    expect(Buffer.byteLength(files['big/dir-0/file-0.md'] ?? '')).toBe(501);
    expect(Buffer.byteLength(files['big/dir-1/file-0.md'] ?? '')).toBe(500);
  });

  it.each([
    { noteCount: 0 },
    { noteCount: -1 },
    { noteCount: 3.5 },
    { noteCount: NaN },
    { totalBytes: Infinity },
    { totalBytes: Number.MAX_SAFE_INTEGER + 1 },
    { totalBytes: 1 },
    { deletionCount: -1 },
    { linkerCount: -1 },
    { mentionCount: -1 },
    { filesPerFolder: 0 },
    { mentionInterval: 0 },
    { cyrillicShare: -0.1 },
    { cyrillicShare: 1.1 },
    { cyrillicShare: NaN },
    { cjkShare: -0.1 },
    { cjkShare: NaN },
    { cjkShare: 0.8 },
    { prose: 'random' as PerformanceVaultProse },
    { proseSeed: -1 },
    { proseSeed: 0.5 },
    { rareTokenShare: -0.1 },
    { rareTokenShare: 1.1 },
    { rareTokenShare: NaN }
  ])('rejects invalid corpus dimensions %j', (options) => {
    expect(() => generatePerformanceVault({ ...SMALL_OPTIONS, ...options })).toThrow(RangeError);
  });
});
