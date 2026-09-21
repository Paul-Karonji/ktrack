import { Controller, Get, Query, BadRequestException } from '@nestjs/common';
import { StorageService, PresignedUploadResult } from './storage.service';

@Controller(['api/media', 'media'])
export class StorageController {
  constructor(private readonly storageService: StorageService) {}

  /**
   * GET /api/media/presigned-url?filename=&mime=
   * Generates a signed R2 PUT upload URL and the public image URL.
   */
  @Get('presigned-url')
  async getPresignedUrl(
    @Query('filename') filename?: string,
    @Query('mime') mime?: string,
    @Query('mimeType') mimeType?: string,
  ): Promise<PresignedUploadResult> {
    const effectiveFilename = filename?.trim();
    if (!effectiveFilename) {
      throw new BadRequestException('Query parameter "filename" is required');
    }

    const effectiveMime = mime?.trim() || mimeType?.trim();
    if (!effectiveMime) {
      throw new BadRequestException('Query parameter "mime" is required');
    }

    return this.storageService.getPresignedUploadUrl(
      effectiveFilename,
      effectiveMime,
    );
  }
}
