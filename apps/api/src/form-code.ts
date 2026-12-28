/**
 * The QR code IEBC prints on results forms: the 15-digit station code, then the
 * form number (34 for Form 34A). Seen on 2022 and July 2026 forms. It shows
 * which station a form belongs to, not that the observer was there.
 */
import { readFileSync } from 'node:fs';
import { Logger } from '@nestjs/common';
import type { FormCheck } from '@votewatch/shared';
import sharp from 'sharp';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';

const FORM_CODE = /^\d{15}3[4-9]$/;

// By default the library downloads this file from a public server.
const wasm = readFileSync(require.resolve('zxing-wasm/reader/zxing_reader.wasm'));
prepareZXingModule({ overrides: { wasmBinary: new Uint8Array(wasm).buffer } });

export const stationOf = (formCode: string) => formCode.slice(0, 15);

/** Null when no form code is readable, or the photo shows more than one. */
export async function readFormCode(photo: Buffer): Promise<string | null> {
  try {
    const { data, info } = await sharp(photo).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const pixels = { data: new Uint8ClampedArray(data), width: info.width, height: info.height, colorSpace: 'srgb' as const };
    const found = await readBarcodes(pixels, { formats: ['QRCode'], tryHarder: true });
    const codes = new Set(found.map((b) => b.text.trim()).filter((text) => FORM_CODE.test(text)));
    return codes.size === 1 ? [...codes][0] : null;
  } catch (error) {
    // Never lose a report because its code could not be read.
    new Logger('FormCode').warn(`QR reading failed: ${error instanceof Error ? error.message : error}`);
    return null;
  }
}

export function checkForm(formCode: string | null, stationCode: string | null): FormCheck {
  if (!stationCode) return null;
  if (!formCode) return 'UNREAD';
  return stationOf(formCode) === stationCode ? 'MATCH' : 'DIFFERENT';
}
