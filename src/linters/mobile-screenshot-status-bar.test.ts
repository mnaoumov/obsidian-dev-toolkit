/**
 * @file
 *
 * Unit tests for `mobile-screenshot-status-bar.ts`: the PNG band decoder over synthetic PNGs of every color type and
 * row filter, and the status-bar shape test over the committed fixtures (the top of a device frame before and after its
 * status bar was painted out, and a page capture whose text reaches the top of the frame).
 */

import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { deflateSync } from 'node:zlib';
import {
  describe,
  expect,
  it
} from 'vitest';

import {
  decodePngBand,
  detectLiveStatusBar,
  detectLiveStatusBarInPng
} from './mobile-screenshot-status-bar.ts';

const FIXTURES = join(import.meta.dirname, '..', '..', 'test-fixtures', 'mobile-screenshots');
const SIGNATURE = Buffer.from([0x89, 0x50, 0x4E, 0x47, 0x0D, 0x0A, 0x1A, 0x0A]);

interface EncodeOptions {
  readonly bitDepth?: number;
  readonly channelCount: number;
  readonly colorType: number;
  readonly filter?: number;
  readonly interlace?: number;
  readonly palette?: Buffer;
  readonly rows: readonly number[][];
  readonly skipHeader?: boolean;
  readonly truncateData?: boolean;
  readonly widthInPixels: number;
}

function chunk(type: string, data: Buffer): Buffer {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length);
  return Buffer.concat([length, Buffer.from(type, 'latin1'), data, Buffer.alloc(4)]);
}

function encodePng(options: EncodeOptions): Buffer {
  const bitDepth = options.bitDepth ?? 8;
  const bytesPerPixel = options.channelCount * bitDepth / 8;
  const filter = options.filter ?? 0;
  const header = Buffer.alloc(13);
  header.writeUInt32BE(options.widthInPixels, 0);
  header.writeUInt32BE(options.rows.length, 4);
  header[8] = bitDepth;
  header[9] = options.colorType;
  header[12] = options.interlace ?? 0;

  const filteredRows = options.rows.map((row, rowIndex) => {
    const previous = options.rows[rowIndex - 1] ?? [];
    const filtered = row.map((value, index) => {
      const left = index >= bytesPerPixel ? row[index - bytesPerPixel] ?? 0 : 0;
      const up = previous[index] ?? 0;
      const upLeft = index >= bytesPerPixel ? previous[index - bytesPerPixel] ?? 0 : 0;
      return (value - predict(filter, left, up, upLeft) + 256) % 256;
    });
    return Buffer.from([filter, ...filtered]);
  });
  let data = deflateSync(Buffer.concat(filteredRows));
  if (options.truncateData === true) {
    data = deflateSync(Buffer.alloc(1));
  }

  return Buffer.concat([
    SIGNATURE,
    ...(options.skipHeader === true ? [] : [chunk('IHDR', header)]),
    chunk('tEXt', Buffer.from('Comment\0synthetic', 'latin1')),
    ...(options.palette === undefined ? [] : [chunk('PLTE', options.palette)]),
    chunk('IDAT', data),
    chunk('IEND', Buffer.alloc(0)),
    Buffer.from('trailing bytes after IEND')
  ]);
}

function predict(filter: number, left: number, up: number, upLeft: number): number {
  switch (filter) {
    case 1: {
      return left;
    }
    case 2: {
      return up;
    }
    case 3: {
      return Math.floor((left + up) / 2);
    }
    case 4: {
      const estimate = left + up - upLeft;
      const distances = [Math.abs(estimate - left), Math.abs(estimate - up), Math.abs(estimate - upLeft)];
      if ((distances[0] ?? 0) <= (distances[1] ?? 0) && (distances[0] ?? 0) <= (distances[2] ?? 0)) {
        return left;
      }
      return (distances[1] ?? 0) <= (distances[2] ?? 0) ? up : upLeft;
    }
    default: {
      return 0;
    }
  }
}

function readFixture(name: string): Buffer {
  return readFileSync(join(FIXTURES, name));
}

const RGB_ROWS = [
  [10, 20, 30, 200, 100, 50, 7, 8, 9],
  [40, 50, 60, 1, 2, 3, 250, 240, 230],
  [70, 80, 90, 120, 130, 140, 99, 98, 97]
];
const RGB_EXPECTED = RGB_ROWS.flat();

describe('decodePngBand', () => {
  it.each([0, 1, 2, 3, 4])('should undo row filter %i', (filter) => {
    const band = decodePngBand(encodePng({ channelCount: 3, colorType: 2, filter, rows: RGB_ROWS, widthInPixels: 3 }), 3);
    expect([...band.rgb]).toEqual(RGB_EXPECTED);
    expect(band).toMatchObject({ heightInPixels: 3, rowCount: 3, widthInPixels: 3 });
  });

  it('should decode only the requested rows', () => {
    const band = decodePngBand(encodePng({ channelCount: 3, colorType: 2, filter: 4, rows: RGB_ROWS, widthInPixels: 3 }), 2);
    expect([...band.rgb]).toEqual(RGB_ROWS.slice(0, 2).flat());
    expect(band.rowCount).toBe(2);
  });

  it('should stop at the image height when the band is taller', () => {
    expect(decodePngBand(encodePng({ channelCount: 3, colorType: 2, rows: RGB_ROWS, widthInPixels: 3 }), 48).rowCount).toBe(3);
  });

  it('should drop alpha from RGBA', () => {
    const band = decodePngBand(encodePng({ channelCount: 4, colorType: 6, rows: [[1, 2, 3, 255, 4, 5, 6, 0]], widthInPixels: 2 }), 1);
    expect([...band.rgb]).toEqual([1, 2, 3, 4, 5, 6]);
  });

  it('should spread grayscale and grayscale with alpha over three channels', () => {
    expect([...decodePngBand(encodePng({ channelCount: 1, colorType: 0, rows: [[9, 200]], widthInPixels: 2 }), 1).rgb]).toEqual([9, 9, 9, 200, 200, 200]);
    expect([...decodePngBand(encodePng({ channelCount: 2, colorType: 4, rows: [[9, 255, 200, 0]], widthInPixels: 2 }), 1).rgb]).toEqual([9, 9, 9, 200, 200, 200]);
  });

  it('should look palette entries up', () => {
    const palette = Buffer.from([1, 2, 3, 4, 5, 6]);
    expect([...decodePngBand(encodePng({ channelCount: 1, colorType: 3, palette, rows: [[1, 0, 7]], widthInPixels: 3 }), 1).rgb]).toEqual([4, 5, 6, 1, 2, 3, 0, 0, 0]);
  });

  it('should keep the high byte of a 16-bit sample', () => {
    const band = decodePngBand(encodePng({ bitDepth: 16, channelCount: 3, colorType: 2, filter: 1, rows: [[10, 1, 20, 2, 30, 3, 40, 4, 50, 5, 60, 6]], widthInPixels: 2 }), 1);
    expect([...band.rgb]).toEqual([10, 20, 30, 40, 50, 60]);
  });

  it.each([
    ['not a PNG', Buffer.from('not a png at all'), 'signature is missing'],
    ['too short', Buffer.from([0x89]), 'signature is missing'],
    ['no IHDR', encodePng({ channelCount: 3, colorType: 2, rows: RGB_ROWS, skipHeader: true, widthInPixels: 3 }), 'IHDR chunk is missing'],
    ['palette without PLTE', encodePng({ channelCount: 1, colorType: 3, rows: [[0]], widthInPixels: 1 }), 'no PLTE chunk'],
    ['unknown color type', encodePng({ channelCount: 3, colorType: 5, rows: RGB_ROWS, widthInPixels: 3 }), 'color type 5 is unknown'],
    ['bit depth 4', encodePng({ bitDepth: 4, channelCount: 1, colorType: 0, rows: [[0]], widthInPixels: 1 }), 'bit depth 4 is not 8 or 16'],
    ['interlaced', encodePng({ channelCount: 3, colorType: 2, interlace: 1, rows: RGB_ROWS, widthInPixels: 3 }), 'interlaced'],
    ['short data', encodePng({ channelCount: 3, colorType: 2, rows: RGB_ROWS, truncateData: true, widthInPixels: 3 }), 'shorter than its header says'],
    ['unknown filter', encodePng({ channelCount: 3, colorType: 2, filter: 9, rows: RGB_ROWS, widthInPixels: 3 }), 'row filter 9 is unknown']
  ])('should refuse %s', (_name, bytes, message) => {
    expect(() => decodePngBand(bytes, 3)).toThrow(message);
  });
});

describe('detectLiveStatusBar', () => {
  it('should report the device frame that still carries the live status bar', () => {
    expect(detectLiveStatusBarInPng(readFixture('device-frame-live-status-bar.png'))).toEqual({
      hasLiveStatusBar: true,
      leftContentColumnCount: 72,
      middleContentColumnCount: 0,
      rightContentColumnCount: 117
    });
  });

  it('should pass the same frame with its status bar painted out', () => {
    expect(detectLiveStatusBarInPng(readFixture('device-frame-painted-status-bar.png'))).toEqual({
      hasLiveStatusBar: false,
      leftContentColumnCount: 0,
      middleContentColumnCount: 0,
      rightContentColumnCount: 0
    });
  });

  it('should pass a page capture whose text reaches the top of the frame', () => {
    expect(detectLiveStatusBarInPng(readFixture('page-frame-content-at-top.png')).hasLiveStatusBar).toBe(false);
  });

  it('should not count a stripe that runs the whole height of the band', () => {
    const widthInPixels = 100;
    const rowCount = 10;
    const rgb = Buffer.alloc(widthInPixels * rowCount * 3);
    for (let y = 0; y < rowCount; y++) {
      for (const x of [5, 6, 95]) {
        rgb.fill(255, (y * widthInPixels + x) * 3, (y * widthInPixels + x) * 3 + 3);
      }
    }
    expect(detectLiveStatusBar({ heightInPixels: rowCount, rgb, rowCount, widthInPixels }).leftContentColumnCount).toBe(0);
  });

  it('should need content at both edges', () => {
    const widthInPixels = 100;
    const rowCount = 10;
    const rgb = Buffer.alloc(widthInPixels * rowCount * 3);
    for (let x = 0; x < 20; x++) {
      rgb.fill(255, (5 * widthInPixels + x) * 3, (5 * widthInPixels + x) * 3 + 3);
    }
    expect(detectLiveStatusBar({ heightInPixels: rowCount, rgb, rowCount, widthInPixels })).toEqual({
      hasLiveStatusBar: false,
      leftContentColumnCount: 20,
      middleContentColumnCount: 0,
      rightContentColumnCount: 0
    });
  });
});
