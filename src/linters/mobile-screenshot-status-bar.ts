/**
 * @file
 *
 * Tells whether a committed mobile screenshot still carries the live Android status bar: the wall clock at the left,
 * the radio and battery icons at the right. A frame that does changes on every re-capture, so it is not reproducible;
 * `obsidian-integration-testing`'s `paintOutStatusBar` paints that band one flat color.
 *
 * The rule was measured on the committed frames of every plugin of this toolkit's author (132 frames, 2026-12-09) and
 * on the nine unpainted device frames they replaced. A pixel is content when it differs from the pixel at the top of
 * its own column, so a panel edge or a scrollbar that runs the whole height of the band is not content. Every unpainted
 * frame held content in the left 30% of the band (the clock) and in the right 35% (the icons), with the middle 35%
 * empty. No committed frame has that shape: a page capture (no status bar at all) is either flat in the band or holds
 * content in the middle too, such as a modal title or a line of note text that reaches the top of the frame. "The band
 * is one flat color" is NOT the rule, since a page capture whose app chrome starts inside the band fails it.
 *
 * The PNG is decoded with `node:zlib` alone, and only as far as the band, so the check costs no dependency and a few
 * milliseconds a frame.
 */

import { inflateSync } from 'node:zlib';

/**
 * The status-bar band height of the `obsidian_screenshots` AVD frames, in pixels of the committed 900 px wide frame.
 */
export const DEFAULT_STATUS_BAR_BAND_HEIGHT_IN_PIXELS = 48;

const CHANNEL_TOLERANCE = 12;
const LEFT_REGION_END_RATIO = 0.3;
const RIGHT_REGION_START_RATIO = 0.65;
const MINIMUM_EDGE_CONTENT_COLUMN_COUNT = 8;

const PNG_SIGNATURE = Buffer.from('89504E470D0A1A0A', 'hex');
const PNG_SIGNATURE_LENGTH = 8;
const CHUNK_HEADER_LENGTH = 8;
const CHUNK_CRC_LENGTH = 4;
const BIT_DEPTH_8 = 8;
const BIT_DEPTH_16 = 16;
const BYTES_PER_16_BIT_SAMPLE = 2;
const MAX_BYTE = 256;
const RGB_CHANNEL_COUNT = 3;

const COLOR_TYPE_GRAYSCALE = 0;
const COLOR_TYPE_RGB = 2;
const COLOR_TYPE_PALETTE = 3;
const COLOR_TYPE_GRAYSCALE_ALPHA = 4;
const COLOR_TYPE_RGBA = 6;
const GRAYSCALE_ALPHA_CHANNEL_COUNT = 2;
const CHANNEL_COUNT_BY_COLOR_TYPE: ReadonlyMap<number, number> = new Map([
  [COLOR_TYPE_GRAYSCALE, 1],
  [COLOR_TYPE_GRAYSCALE_ALPHA, GRAYSCALE_ALPHA_CHANNEL_COUNT],
  [COLOR_TYPE_PALETTE, 1],
  [COLOR_TYPE_RGB, RGB_CHANNEL_COUNT],
  [COLOR_TYPE_RGBA, RGB_CHANNEL_COUNT + 1]
]);

const IHDR_HEIGHT_OFFSET = 4;
const IHDR_BIT_DEPTH_OFFSET = 8;
const IHDR_COLOR_TYPE_OFFSET = 9;
const IHDR_INTERLACE_OFFSET = 12;
const CHUNK_TYPE_OFFSET = 4;

const FILTER_NONE = 0;
const FILTER_SUB = 1;
const FILTER_UP = 2;
const FILTER_AVERAGE = 3;
const FILTER_PAETH = 4;
const AVERAGE_FILTER_DIVISOR = 2;

/**
 * The top rows of a PNG, as RGB.
 */
export interface DecodedPngBand {
  /**
   * The full height of the image, in pixels.
   */
  readonly heightInPixels: number;

  /**
   * The band's pixels, row by row, three bytes (red, green, blue) a pixel.
   */
  readonly rgb: Buffer;

  /**
   * The number of rows decoded: the requested band, or the whole image when it is shorter.
   */
  readonly rowCount: number;

  /**
   * The width of the image, in pixels.
   */
  readonly widthInPixels: number;
}

/**
 * What {@link detectLiveStatusBar} found in a frame's top band.
 */
export interface LiveStatusBarVerdict {
  /**
   * Whether the band has the shape of a live status bar.
   */
  readonly hasLiveStatusBar: boolean;

  /**
   * The number of columns in the left 30% of the band that hold content.
   */
  readonly leftContentColumnCount: number;

  /**
   * The number of columns in the middle 35% of the band that hold content.
   */
  readonly middleContentColumnCount: number;

  /**
   * The number of columns in the right 35% of the band that hold content.
   */
  readonly rightContentColumnCount: number;
}

interface PngHeader {
  readonly bitDepth: number;
  readonly channelCount: number;
  readonly colorType: number;
  readonly heightInPixels: number;
  readonly widthInPixels: number;
}

interface WriteRgbRowParams {
  readonly header: PngHeader;
  readonly palette: Buffer;
  readonly rgb: Buffer;
  readonly row: Buffer;
  readonly y: number;
}

/**
 * Decodes the top rows of a PNG into RGB, without decoding the rest of the image.
 *
 * Handles 8- and 16-bit non-interlaced PNGs of every color type; alpha is dropped and a 16-bit sample keeps its high
 * byte.
 *
 * @param bytes - The PNG file.
 * @param rowCount - How many rows from the top to decode.
 * @returns The decoded band.
 * @throws If the bytes are not a PNG this function can read.
 */
export function decodePngBand(bytes: Uint8Array, rowCount: number): DecodedPngBand {
  const buffer = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (buffer.length < PNG_SIGNATURE_LENGTH || !buffer.subarray(0, PNG_SIGNATURE_LENGTH).equals(PNG_SIGNATURE)) {
    throw new Error('Not a PNG file: the signature is missing.');
  }

  let header: null | PngHeader = null;
  let palette: Buffer | null = null;
  const dataChunks: Buffer[] = [];
  let offset = PNG_SIGNATURE_LENGTH;
  let isEnd = false;
  while (!isEnd && offset + CHUNK_HEADER_LENGTH <= buffer.length) {
    const length = buffer.readUInt32BE(offset);
    const type = buffer.toString('latin1', offset + CHUNK_TYPE_OFFSET, offset + CHUNK_HEADER_LENGTH);
    const data = buffer.subarray(offset + CHUNK_HEADER_LENGTH, offset + CHUNK_HEADER_LENGTH + length);
    switch (type) {
      case 'IDAT': {
        dataChunks.push(data);
        break;
      }
      case 'IEND': {
        isEnd = true;
        break;
      }
      case 'IHDR': {
        header = readHeader(data);
        break;
      }
      case 'PLTE': {
        palette = data;
        break;
      }
      default: {
        break;
      }
    }
    offset += CHUNK_HEADER_LENGTH + length + CHUNK_CRC_LENGTH;
  }

  if (header === null) {
    throw new Error('Not a PNG file this check can read: the IHDR chunk is missing.');
  }
  if (header.colorType === COLOR_TYPE_PALETTE && palette === null) {
    throw new Error('Not a PNG file this check can read: a palette image has no PLTE chunk.');
  }

  const bytesPerPixel = header.channelCount * header.bitDepth / BIT_DEPTH_8;
  const stride = header.widthInPixels * bytesPerPixel;
  const decodedRowCount = Math.min(rowCount, header.heightInPixels);
  const inflated = inflateSync(Buffer.concat(dataChunks));
  if (inflated.length < decodedRowCount * (stride + 1)) {
    throw new Error('Not a PNG file this check can read: the image data is shorter than its header says.');
  }

  const rgb = Buffer.alloc(decodedRowCount * header.widthInPixels * RGB_CHANNEL_COUNT);
  let previousRow: Buffer = Buffer.alloc(stride);
  for (let y = 0; y < decodedRowCount; y++) {
    const rowOffset = y * (stride + 1);
    const row = unfilterRow(inflated.readUInt8(rowOffset), inflated.subarray(rowOffset + 1, rowOffset + 1 + stride), previousRow, bytesPerPixel);
    writeRgbRow({ header, palette: palette ?? Buffer.alloc(0), rgb, row, y });
    previousRow = row;
  }

  return {
    heightInPixels: header.heightInPixels,
    rgb,
    rowCount: decodedRowCount,
    widthInPixels: header.widthInPixels
  };
}

/**
 * Tells whether a frame's top band has the shape of a live Android status bar: content at the left edge and at the
 * right edge, nothing in the middle.
 *
 * @param band - The frame's top rows, from {@link decodePngBand}.
 * @returns The verdict and the column counts it rests on.
 */
export function detectLiveStatusBar(band: DecodedPngBand): LiveStatusBarVerdict {
  const { rgb, rowCount, widthInPixels } = band;
  const leftEnd = Math.floor(widthInPixels * LEFT_REGION_END_RATIO);
  const rightStart = Math.floor(widthInPixels * RIGHT_REGION_START_RATIO);
  let leftContentColumnCount = 0;
  let middleContentColumnCount = 0;
  let rightContentColumnCount = 0;

  for (let x = 0; x < widthInPixels; x++) {
    if (!hasColumnContent(rgb, widthInPixels, rowCount, x)) {
      continue;
    }
    if (x < leftEnd) {
      leftContentColumnCount++;
    } else if (x < rightStart) {
      middleContentColumnCount++;
    } else {
      rightContentColumnCount++;
    }
  }

  return {
    hasLiveStatusBar: leftContentColumnCount >= MINIMUM_EDGE_CONTENT_COLUMN_COUNT
      && rightContentColumnCount >= MINIMUM_EDGE_CONTENT_COLUMN_COUNT
      && middleContentColumnCount === 0,
    leftContentColumnCount,
    middleContentColumnCount,
    rightContentColumnCount
  };
}

/**
 * Tells whether a PNG frame still carries the live Android status bar in its top band.
 *
 * @param bytes - The PNG file.
 * @param bandHeightInPixels - The status-bar band height. Default {@link DEFAULT_STATUS_BAR_BAND_HEIGHT_IN_PIXELS}.
 * @returns The verdict.
 */
export function detectLiveStatusBarInPng(
  bytes: Uint8Array,
  bandHeightInPixels = DEFAULT_STATUS_BAR_BAND_HEIGHT_IN_PIXELS
): LiveStatusBarVerdict {
  return detectLiveStatusBar(decodePngBand(bytes, bandHeightInPixels));
}

function hasColumnContent(rgb: Buffer, widthInPixels: number, rowCount: number, x: number): boolean {
  const top = x * RGB_CHANNEL_COUNT;
  for (let y = 1; y < rowCount; y++) {
    const offset = (y * widthInPixels + x) * RGB_CHANNEL_COUNT;
    for (let channel = 0; channel < RGB_CHANNEL_COUNT; channel++) {
      if (Math.abs(rgb.readUInt8(offset + channel) - rgb.readUInt8(top + channel)) > CHANNEL_TOLERANCE) {
        return true;
      }
    }
  }
  return false;
}

function paeth(left: number, up: number, upLeft: number): number {
  const estimate = left + up - upLeft;
  const leftDistance = Math.abs(estimate - left);
  const upDistance = Math.abs(estimate - up);
  const upLeftDistance = Math.abs(estimate - upLeft);
  if (leftDistance <= upDistance && leftDistance <= upLeftDistance) {
    return left;
  }
  return upDistance <= upLeftDistance ? up : upLeft;
}

function predict(filter: number, left: number, up: number, upLeft: number): number {
  switch (filter) {
    case FILTER_AVERAGE: {
      return Math.floor((left + up) / AVERAGE_FILTER_DIVISOR);
    }
    case FILTER_NONE: {
      return 0;
    }
    case FILTER_PAETH: {
      return paeth(left, up, upLeft);
    }
    case FILTER_SUB: {
      return left;
    }
    case FILTER_UP: {
      return up;
    }
    default: {
      throw new Error(`Not a PNG file this check can read: row filter ${String(filter)} is unknown.`);
    }
  }
}

function readHeader(data: Buffer): PngHeader {
  const widthInPixels = data.readUInt32BE(0);
  const heightInPixels = data.readUInt32BE(IHDR_HEIGHT_OFFSET);
  const bitDepth = data.readUInt8(IHDR_BIT_DEPTH_OFFSET);
  const colorType = data.readUInt8(IHDR_COLOR_TYPE_OFFSET);
  const interlaceMethod = data.readUInt8(IHDR_INTERLACE_OFFSET);
  const channelCount = CHANNEL_COUNT_BY_COLOR_TYPE.get(colorType);
  if (channelCount === undefined) {
    throw new Error(`Not a PNG file this check can read: color type ${String(colorType)} is unknown.`);
  }
  if (bitDepth !== BIT_DEPTH_8 && bitDepth !== BIT_DEPTH_16) {
    throw new Error(`Not a PNG file this check can read: bit depth ${String(bitDepth)} is not 8 or 16.`);
  }
  if (interlaceMethod !== 0) {
    throw new Error('Not a PNG file this check can read: the image is interlaced.');
  }
  return { bitDepth, channelCount, colorType, heightInPixels, widthInPixels };
}

function unfilterRow(filter: number, filtered: Buffer, previousRow: Buffer, bytesPerPixel: number): Buffer {
  const row = Buffer.alloc(filtered.length);
  for (let index = 0; index < filtered.length; index++) {
    const left = index >= bytesPerPixel ? row.readUInt8(index - bytesPerPixel) : 0;
    const up = previousRow.readUInt8(index);
    const upLeft = index >= bytesPerPixel ? previousRow.readUInt8(index - bytesPerPixel) : 0;
    row.writeUInt8((filtered.readUInt8(index) + predict(filter, left, up, upLeft)) % MAX_BYTE, index);
  }
  return row;
}

function writeRgbRow(params: WriteRgbRowParams): void {
  const { header, palette, rgb, row, y } = params;
  const sampleStep = header.bitDepth === BIT_DEPTH_16 ? BYTES_PER_16_BIT_SAMPLE : 1;
  const pixelStep = header.channelCount * sampleStep;
  for (let x = 0; x < header.widthInPixels; x++) {
    const source = x * pixelStep;
    const target = (y * header.widthInPixels + x) * RGB_CHANNEL_COUNT;
    if (header.colorType === COLOR_TYPE_PALETTE) {
      const paletteOffset = row.readUInt8(source) * RGB_CHANNEL_COUNT;
      if (paletteOffset + RGB_CHANNEL_COUNT <= palette.length) {
        palette.copy(rgb, target, paletteOffset, paletteOffset + RGB_CHANNEL_COUNT);
      }
    } else if (header.colorType === COLOR_TYPE_GRAYSCALE || header.colorType === COLOR_TYPE_GRAYSCALE_ALPHA) {
      rgb.fill(row.readUInt8(source), target, target + RGB_CHANNEL_COUNT);
    } else {
      for (let channel = 0; channel < RGB_CHANNEL_COUNT; channel++) {
        rgb.writeUInt8(row.readUInt8(source + channel * sampleStep), target + channel);
      }
    }
  }
}
