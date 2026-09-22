import { Injectable, BadRequestException, Logger, Optional } from '@nestjs/common';
import { S3Client, PutObjectCommand } from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { randomUUID } from 'crypto';

export const ALLOWED_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export type AllowedMimeType = (typeof ALLOWED_MIME_TYPES)[number];

export interface PresignedUploadResult {
  uploadUrl: string;
  publicUrl: string;
  key: string;
}

export interface StorageServiceConfig {
  accountId?: string;
  accessKeyId?: string;
  secretAccessKey?: string;
  bucketName?: string;
  publicUrl?: string;
  endpoint?: string;
  s3Client?: S3Client;
}

@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly s3Client: S3Client;
  private readonly bucketName: string;
  private readonly publicUrl: string;

  constructor(@Optional() config?: StorageServiceConfig) {
    const accountId = config?.accountId || process.env.R2_ACCOUNT_ID || '';
    const accessKeyId = config?.accessKeyId || process.env.R2_ACCESS_KEY_ID || '';
    const secretAccessKey = config?.secretAccessKey || process.env.R2_SECRET_ACCESS_KEY || '';
    this.bucketName = config?.bucketName || process.env.R2_BUCKET_NAME || 'votewatch';
    this.publicUrl = (
      config?.publicUrl ||
      process.env.R2_PUBLIC_URL ||
      'https://pub-8390983c57874384ac907d4a94c0a972.r2.dev'
    ).replace(/\/+$/, '');

    const endpoint =
      config?.endpoint ||
      process.env.R2_ENDPOINT ||
      (accountId ? `https://${accountId}.r2.cloudflarestorage.com` : undefined);

    this.s3Client =
      config?.s3Client ||
      new S3Client({
        region: 'auto',
        endpoint,
        credentials: {
          accessKeyId,
          secretAccessKey,
        },
      });
  }

  /**
   * Generates a presigned PUT URL for direct client-to-R2 upload,
   * along with the canonical public URL and object storage key.
   *
   * @param filename Client-provided file name (e.g. 'form34a.jpg')
   * @param mimeType MIME type of the file (whitelisted: image/jpeg, image/png, image/webp)
   * @returns Object containing presigned uploadUrl, public canonical URL, and storage key
   */
  async getPresignedUploadUrl(
    filename: string,
    mimeType: string,
  ): Promise<PresignedUploadResult> {
    if (!filename || typeof filename !== 'string' || filename.trim() === '') {
      throw new BadRequestException('A valid filename is required');
    }

    if (!mimeType || typeof mimeType !== 'string' || mimeType.trim() === '') {
      throw new BadRequestException('A valid MIME type is required');
    }

    const normalizedMime = mimeType.trim().toLowerCase();
    if (!ALLOWED_MIME_TYPES.includes(normalizedMime as AllowedMimeType)) {
      throw new BadRequestException(
        `Invalid MIME type: "${mimeType}". Allowed types are: ${ALLOWED_MIME_TYPES.join(', ')}`,
      );
    }

    const extension = this.resolveExtension(
      filename.trim(),
      normalizedMime as AllowedMimeType,
    );
    const uuid = randomUUID();
    const key = `photos/${uuid}.${extension}`;

    const command = new PutObjectCommand({
      Bucket: this.bucketName,
      Key: key,
      ContentType: normalizedMime,
    });

    // 900 seconds = 15 minutes presigned URL lifetime
    const uploadUrl = await getSignedUrl(this.s3Client, command, {
      expiresIn: 900,
    });

    const publicUrl = `${this.publicUrl}/${key}`;

    return {
      uploadUrl,
      publicUrl,
      key,
    };
  }

  private resolveExtension(
    filename: string,
    mimeType: AllowedMimeType,
  ): string {
    const mimeDefaultExtensions: Record<AllowedMimeType, string> = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
    };

    if (filename.includes('.')) {
      const parts = filename.split('.');
      const candidateExt = parts[parts.length - 1].toLowerCase();

      if (
        mimeType === 'image/jpeg' &&
        (candidateExt === 'jpg' || candidateExt === 'jpeg')
      ) {
        return candidateExt;
      }
      if (mimeType === 'image/png' && candidateExt === 'png') {
        return 'png';
      }
      if (mimeType === 'image/webp' && candidateExt === 'webp') {
        return 'webp';
      }
    }

    return mimeDefaultExtensions[mimeType];
  }
}
