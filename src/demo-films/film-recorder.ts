/**
 * @file
 *
 * Records a demo film from screenshots: each {@link FilmRecorder.shot} writes one frame and the manifest, and
 * {@link FilmRecorder.finish} marks the film complete for `encode-demo-films`.
 *
 * It takes the PNG bytes and imports nothing from `obsidian-integration-testing`, so it stays loadable without that
 * optional peer. In an integration test, pass it what `captureObsidianScreenshot()` returns.
 *
 * Re-implemented after `obsidian-plugin-dev-kit`'s `src/e2e/demo/create-demo.ts` film half (v0.4.0, aa82d95, MIT,
 * Copyright (c) Dimagious).
 */

import { join } from '@mnaoumov/typescript-lib/path';
import { ensureNonNullable } from '@mnaoumov/typescript-lib/type-guards';
import {
  mkdir,
  rm,
  writeFile
} from 'node:fs/promises';

import type {
  FilmFrame,
  FilmKind,
  FilmManifest,
  FilmPointer,
  FilmTheme
} from './film-manifest.ts';
import type { PngSize } from './png-size.ts';

import {
  assertFilmName,
  FILM_MANIFEST_FILE_NAME,
  FILM_MANIFEST_VERSION,
  serializeFilmManifest
} from './film-manifest.ts';
import { readPngSize } from './png-size.ts';

/**
 * The hold of a frame when {@link FilmRecorderShotOptions.hold} is not given, in seconds.
 */
export const DEFAULT_FILM_HOLD_IN_SECONDS = 1;

const FRAME_NUMBER_DIGIT_COUNT = 4;

/**
 * Options of one {@link FilmRecorder.shot}.
 */
export interface FilmRecorderShotOptions {
  /**
   * The step this frame shows. A caption equal to the previous one continues that step; a new one adds a step. A line
   * break splits it into a heading and a text in the phone layout. Defaults to no step.
   */
  readonly caption?: string;

  /**
   * How long the frame is shown, in seconds. Defaults to {@link DEFAULT_FILM_HOLD_IN_SECONDS}.
   */
  readonly hold?: number;

  /**
   * The pointer drawn over the frame, in CSS pixels. Defaults to none.
   */
  readonly pointer?: FilmPointer;
}

/**
 * Parameters of {@link startFilm}.
 */
export interface StartFilmParams {
  /**
   * The folder that holds every film; this film goes into `<filmsFolder>/<name>/`.
   */
  readonly filmsFolder: string;

  /**
   * What the film shows. Defaults to `'desktop'`.
   */
  readonly kind?: FilmKind;

  /**
   * The film's name: lowercase letters, digits and dashes. It names the folder and the encoded files.
   */
  readonly name: string;

  /**
   * The device pixel ratio the screenshots are taken at. Defaults to `1`.
   */
  readonly scale?: number;

  /**
   * The theme the film is shot in. Defaults to `null` (unknown, the light phone layout).
   */
  readonly theme?: FilmTheme | null;
}

/**
 * Records one film. Get one from {@link startFilm}.
 */
export class FilmRecorder {
  /**
   * The film's folder.
   */
  public readonly folder: string;

  private readonly captions: string[] = [];
  private readonly frames: FilmFrame[] = [];
  private isFinished = false;
  private readonly params: StartFilmParams;
  private size: null | PngSize = null;

  /**
   * Creates a recorder. Use {@link startFilm}, which also empties the film's folder.
   *
   * @param folder - The film's folder.
   * @param params - The film's parameters.
   */
  // eslint-disable-next-line typescript-dev-toolkit/params-options-name-match -- The recorder keeps the parameters of `startFilm`, which creates it.
  public constructor(folder: string, params: StartFilmParams) {
    this.folder = folder;
    this.params = params;
  }

  /**
   * Marks the film complete, so `encode-demo-films` encodes it.
   *
   * @returns The final manifest.
   * @throws When no frame was shot.
   */
  public async finish(): Promise<FilmManifest> {
    this.assertNotFinished();
    if (this.frames.length === 0) {
      throw new Error(`Film "${this.params.name}" has no frames: call shot() before finish().`);
    }
    this.isFinished = true;
    return await this.writeManifest(true);
  }

  /**
   * Adds one frame.
   *
   * @param png - The screenshot, as PNG bytes.
   * @param options - The frame's hold, caption and pointer.
   * @throws When the screenshot is not a PNG, or its size differs from the first frame's.
   */
  public async shot(png: Uint8Array, options: FilmRecorderShotOptions = {}): Promise<void> {
    this.assertNotFinished();
    const size = readPngSize(png);
    if (this.size !== null && (size.width !== this.size.width || size.height !== this.size.height)) {
      throw new Error(
        `Film "${this.params.name}": frame ${String(this.frames.length + 1)} is ${String(size.width)} x ${String(size.height)} px, but the film is ${String(this.size.width)} x ${String(this.size.height)} px. Keep the window size fixed while recording.`
      );
    }
    const hold = options.hold ?? DEFAULT_FILM_HOLD_IN_SECONDS;
    if (!(hold > 0) || !Number.isFinite(hold)) {
      throw new Error(`Film "${this.params.name}": hold must be a number of seconds above 0, got ${String(hold)}.`);
    }
    this.size = size;
    const file = `frame-${String(this.frames.length + 1).padStart(FRAME_NUMBER_DIGIT_COUNT, '0')}.png`;
    await writeFile(join(this.folder, file), png);
    this.frames.push({
      caption: this.captionIndex(options.caption),
      file,
      hold,
      pointer: options.pointer ?? null
    });
    await this.writeManifest(false);
  }

  private assertNotFinished(): void {
    if (this.isFinished) {
      throw new Error(`Film "${this.params.name}" is already finished.`);
    }
  }

  private captionIndex(caption: string | undefined): null | number {
    if (caption === undefined) {
      return null;
    }
    if (this.captions.at(-1) !== caption) {
      this.captions.push(caption);
    }
    return this.captions.length - 1;
  }

  private async writeManifest(isComplete: boolean): Promise<FilmManifest> {
    // Called only after a shot, which sets the size.
    const size = ensureNonNullable(this.size);
    const manifest: FilmManifest = {
      captions: [...this.captions],
      complete: isComplete,
      frames: [...this.frames],
      height: size.height,
      kind: this.params.kind ?? 'desktop',
      name: this.params.name,
      scale: this.params.scale ?? 1,
      theme: this.params.theme ?? null,
      version: FILM_MANIFEST_VERSION,
      width: size.width
    };
    await writeFile(join(this.folder, FILM_MANIFEST_FILE_NAME), serializeFilmManifest(manifest));
    return manifest;
  }
}

/**
 * Starts recording a film: empties `<filmsFolder>/<name>/` and writes an incomplete manifest there.
 *
 * @param params - The film's parameters.
 * @returns The recorder.
 * @throws When the name or the scale is invalid.
 */
export async function startFilm(params: StartFilmParams): Promise<FilmRecorder> {
  assertFilmName(params.name);
  const scale = params.scale ?? 1;
  if (!(scale > 0) || !Number.isFinite(scale)) {
    throw new Error(`Film "${params.name}": scale must be a number above 0, got ${String(scale)}.`);
  }
  const folder = join(params.filmsFolder, params.name);
  await rm(folder, { force: true, recursive: true });
  await mkdir(folder, { recursive: true });
  const recorder = new FilmRecorder(folder, params);
  await writeFile(
    join(folder, FILM_MANIFEST_FILE_NAME),
    serializeFilmManifest({
      captions: [],
      complete: false,
      frames: [],
      height: null,
      kind: params.kind ?? 'desktop',
      name: params.name,
      scale,
      theme: params.theme ?? null,
      version: FILM_MANIFEST_VERSION,
      width: null
    })
  );
  return recorder;
}
