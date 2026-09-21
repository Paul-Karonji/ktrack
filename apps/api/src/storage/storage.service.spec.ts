import { describe, it, expect, beforeEach, vi } from 'vitest';
import { BadRequestException } from '@nestjs/common';
import { StorageService, ALLOWED_MIME_TYPES } from './storage.service';
import { StorageController } from './storage.controller';

describe('StorageService', () => {
  let service: StorageService;

  beforeEach(() => {
    // Ensure environment variables are set for tests
    process.env.R2_ACCOUNT_ID = 'REMOVEDxxxxxxxxxxxxxxxxxxxxxxxxx';
    process.env.R2_ACCESS_KEY_ID = 'REMOVEDxxxxxxxxxxxxxxxxxxxxxxxxx';
    process.env.R2_SECRET_ACCESS_KEY = 'REMOVEDxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx';
    process.env.R2_BUCKET_NAME = 'votewatch';
    process.env.R2_PUBLIC_URL = 'https://pub-8390983c57874384ac907d4a94c0a972.r2.dev';
    process.env.R2_ENDPOINT = 'https://REMOVEDxxxxxxxxxxxxxxxxxxxxxxxxx.r2.cloudflarestorage.com';

    service = new StorageService();
  });

  describe('Presigned URL Generation', () => {
    it.each(ALLOWED_MIME_TYPES)(
      'should generate signed PUT URL for allowed MIME type: %s',
      async (mimeType) => {
        const result = await service.getPresignedUploadUrl('test-photo.jpg', mimeType);

        expect(result).toBeDefined();
        expect(result.uploadUrl).toBeDefined();
        expect(result.publicUrl).toBeDefined();
        expect(result.key).toBeDefined();

        // Presigned upload URL should point to Cloudflare R2 endpoint and contain SigV4 query params
        expect(result.uploadUrl).toContain('r2.cloudflarestorage.com');
        expect(result.uploadUrl).toContain('votewatch');
        expect(result.uploadUrl).toContain('X-Amz-Expires=900');
        expect(result.uploadUrl).toContain('X-Amz-Algorithm=AWS4-HMAC-SHA256');

        // Key must follow photos/{uuid}.{ext}
        const keyPattern = /^photos\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp)$/;
        expect(result.key).toMatch(keyPattern);

        // Public URL format: ${R2_PUBLIC_URL}/${key}
        expect(result.publicUrl).toBe(`https://pub-8390983c57874384ac907d4a94c0a972.r2.dev/${result.key}`);
      },
    );

    it('should correctly derive file extensions for JPEG, PNG, and WebP', async () => {
      const jpegRes = await service.getPresignedUploadUrl('ballot-form.jpg', 'image/jpeg');
      expect(jpegRes.key).toMatch(/\.jpg$/);
      expect(jpegRes.publicUrl).toMatch(/\.jpg$/);

      const pngRes = await service.getPresignedUploadUrl('polling-station.png', 'image/png');
      expect(pngRes.key).toMatch(/\.png$/);
      expect(pngRes.publicUrl).toMatch(/\.png$/);

      const webpRes = await service.getPresignedUploadUrl('result-sheet.webp', 'image/webp');
      expect(webpRes.key).toMatch(/\.webp$/);
      expect(webpRes.publicUrl).toMatch(/\.webp$/);
    });

    it('should assign appropriate extension when filename lacks extension', async () => {
      const res = await service.getPresignedUploadUrl('uploadedfile', 'image/png');
      expect(res.key).toMatch(/\.png$/);
      expect(res.publicUrl).toMatch(/\.png$/);
    });
  });

  describe('MIME Type Whitelist Validation', () => {
    const invalidTypes = [
      'application/pdf',
      'text/plain',
      'image/gif',
      'application/octet-stream',
      'video/mp4',
      'application/json',
    ];

    it.each(invalidTypes)(
      'should reject invalid MIME type: %s with BadRequestException',
      async (invalidMime) => {
        await expect(
          service.getPresignedUploadUrl('document.pdf', invalidMime),
        ).rejects.toThrow(BadRequestException);
      },
    );

    it('should reject empty or undefined MIME type with BadRequestException', async () => {
      await expect(
        service.getPresignedUploadUrl('photo.jpg', '' as any),
      ).rejects.toThrow(BadRequestException);
    });

    it('should reject empty filename with BadRequestException', async () => {
      await expect(
        service.getPresignedUploadUrl('', 'image/jpeg'),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('R2 URL Formatting', () => {
    it('should handle public URL without double slashes even if base URL has trailing slash', async () => {
      const customService = new StorageService({
        publicUrl: 'https://pub-8390983c57874384ac907d4a94c0a972.r2.dev///',
      });
      const result = await customService.getPresignedUploadUrl('test.jpg', 'image/jpeg');
      expect(result.publicUrl).toBe(`https://pub-8390983c57874384ac907d4a94c0a972.r2.dev/${result.key}`);
      expect(result.publicUrl).not.toContain('.dev//photos');
    });
  });
});

describe('StorageController', () => {
  let controller: StorageController;
  let service: StorageService;

  beforeEach(() => {
    process.env.R2_ACCOUNT_ID = 'REMOVEDxxxxxxxxxxxxxxxxxxxxxxxxx';
    process.env.R2_ACCESS_KEY_ID = 'REMOVEDxxxxxxxxxxxxxxxxxxxxxxxxx';
    process.env.R2_SECRET_ACCESS_KEY = 'REMOVEDxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx';
    process.env.R2_BUCKET_NAME = 'votewatch';
    process.env.R2_PUBLIC_URL = 'https://pub-8390983c57874384ac907d4a94c0a972.r2.dev';
    process.env.R2_ENDPOINT = 'https://REMOVEDxxxxxxxxxxxxxxxxxxxxxxxxx.r2.cloudflarestorage.com';

    service = new StorageService();
    controller = new StorageController(service);
  });

  it('should return presigned URL when valid filename and mime are provided', async () => {
    const response = await controller.getPresignedUrl('form34a.jpg', 'image/jpeg');

    expect(response).toBeDefined();
    expect(response.uploadUrl).toContain('r2.cloudflarestorage.com');
    expect(response.publicUrl).toContain('https://pub-8390983c57874384ac907d4a94c0a972.r2.dev/photos/');
    expect(response.key).toMatch(/^photos\/[0-9a-f-]{36}\.jpg$/);
  });

  it('should support mimeType query parameter fallback', async () => {
    const response = await controller.getPresignedUrl('evidence.png', undefined, 'image/png');

    expect(response).toBeDefined();
    expect(response.key).toMatch(/\.png$/);
  });

  it('should throw BadRequestException when filename query parameter is missing', async () => {
    await expect(controller.getPresignedUrl('', 'image/jpeg')).rejects.toThrow(
      BadRequestException,
    );
  });

  it('should throw BadRequestException when mime query parameter is missing', async () => {
    await expect(controller.getPresignedUrl('form.jpg', undefined, undefined)).rejects.toThrow(
      BadRequestException,
    );
  });

  it('should throw BadRequestException when mime is not whitelisted', async () => {
    await expect(controller.getPresignedUrl('document.pdf', 'application/pdf')).rejects.toThrow(
      BadRequestException,
    );
  });
});
