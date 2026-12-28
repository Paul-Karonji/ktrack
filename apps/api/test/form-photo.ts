import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import sharp from 'sharp';
import { prepareZXingModule, writeBarcode } from 'zxing-wasm/writer';

const wasm = readFileSync(require.resolve('zxing-wasm/writer/zxing_writer.wasm'));
prepareZXingModule({ overrides: { wasmBinary: new Uint8Array(wasm).buffer } });

/** A phone-sized page with QR codes along the top, about a tenth of its width like the real form. */
export async function formPhoto(codes: string[], { turn = 0, blur = 0 } = {}): Promise<Buffer> {
  const size = 150;
  const marks = await Promise.all(
    codes.map(async (text, i) => {
      const { svg } = await writeBarcode(text, { format: 'QRCode' });
      const input = await sharp(Buffer.from(svg), { density: 300 }).resize(size, size, { kernel: 'nearest' }).flatten({ background: '#fff' }).png().toBuffer();
      return { input, left: 1150 - i * 300, top: 80 };
    }),
  );
  // Some noise, so that no two photos are the same file.
  const noise = await sharp(randomBytes(64 * 64 * 3), { raw: { width: 64, height: 64, channels: 3 } }).png().toBuffer();
  const page = await sharp({ create: { width: 1414, height: 2000, channels: 3, background: '#dde5dd' } })
    .composite([...marks, { input: noise, left: 100, top: 1500 }])
    .png()
    .toBuffer();
  const photo = sharp(page).rotate(turn, { background: '#333' });
  return (blur ? photo.blur(blur) : photo).jpeg({ quality: 70 }).toBuffer();
}
