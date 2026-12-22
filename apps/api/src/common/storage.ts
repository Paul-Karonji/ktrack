import { Injectable } from '@nestjs/common';
import { GetObjectCommand, PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import sharp from 'sharp';
import { config } from '../config';

export const MAX_PHOTO_BYTES = 5 * 1024 * 1024;

const MAX_EDGE = 2000;

/**
 * Decodes and re-encodes, so only real pictures are stored and camera metadata
 * (including GPS position) never reaches the public. Null if not an image.
 */
export async function cleanImage(bytes: Buffer): Promise<Buffer | null> {
  try {
    const image = sharp(bytes, { limitInputPixels: 50_000_000, failOn: 'error' });
    const { format } = await image.metadata();
    if (format !== 'jpeg' && format !== 'png' && format !== 'webp') return null;
    return await image
      .rotate()
      .resize({ width: MAX_EDGE, height: MAX_EDGE, fit: 'inside', withoutEnlargement: true })
      .flatten({ background: '#ffffff' })
      .jpeg({ quality: 85 })
      .toBuffer();
  } catch {
    return null;
  }
}

/**
 * Objects are written once by the API and never by a client, so no upload URL
 * exists that could replace evidence.
 */
@Injectable()
export class Storage {
  private readonly s3 =
    config.STORAGE_DRIVER === 'r2'
      ? new S3Client({
          region: 'auto',
          endpoint: config.R2_ENDPOINT,
          credentials: { accessKeyId: config.R2_ACCESS_KEY_ID!, secretAccessKey: config.R2_SECRET_ACCESS_KEY! },
        })
      : null;

  async put(key: string, bytes: Buffer, mime: string): Promise<void> {
    if (this.s3) {
      await this.s3.send(
        new PutObjectCommand({ Bucket: config.R2_BUCKET_NAME, Key: key, Body: bytes, ContentType: mime, IfNoneMatch: '*' }),
      );
      return;
    }
    const file = this.localPath(key);
    await mkdir(path.dirname(file), { recursive: true });
    await writeFile(file, bytes, { flag: 'wx' });
  }

  async get(key: string): Promise<Buffer | null> {
    try {
      if (!this.s3) return await readFile(this.localPath(key));
      const out = await this.s3.send(new GetObjectCommand({ Bucket: config.R2_BUCKET_NAME, Key: key }));
      return Buffer.from(await out.Body!.transformToByteArray());
    } catch (error) {
      const name = (error as { name?: string; code?: string }).name;
      if (name === 'NoSuchKey' || (error as { code?: string }).code === 'ENOENT') return null;
      throw error;
    }
  }

  /** R2 serves photos directly; the local driver goes through the API. */
  url(photo: { id: string; key: string }): string {
    return this.s3 ? `${config.R2_PUBLIC_URL!.replace(/\/+$/, '')}/${photo.key}` : `/api/photos/${photo.id}/image`;
  }

  private localPath(key: string): string {
    return path.resolve(config.LOCAL_STORAGE_DIR, key);
  }
}
