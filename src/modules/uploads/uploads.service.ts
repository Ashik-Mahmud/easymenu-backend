import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  InternalServerErrorException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { v2 as cloudinary, UploadApiResponse } from 'cloudinary';

const MAX_FILE_SIZE = 2 * 1024 * 1024;
const MIME_TYPES = new Map([
  [
    'image/jpeg',
    (buffer: Buffer) =>
      buffer.length >= 3 &&
      buffer[0] === 0xff &&
      buffer[1] === 0xd8 &&
      buffer[2] === 0xff,
  ],
  [
    'image/png',
    (buffer: Buffer) =>
      buffer.length >= 8 &&
      buffer
        .subarray(0, 8)
        .equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])),
  ],
  [
    'image/webp',
    (buffer: Buffer) =>
      buffer.length >= 12 &&
      buffer.toString('ascii', 0, 4) === 'RIFF' &&
      buffer.toString('ascii', 8, 12) === 'WEBP',
  ],
]);

@Injectable()
export class UploadsService {
  constructor(private readonly configService: ConfigService) {}

  async saveImage(hotelId: string | null, file?: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('An image file is required.');
    }
    if (file.size > MAX_FILE_SIZE) {
      throw new BadRequestException('Image files must be 2 MB or smaller.');
    }

    const validateSignature = MIME_TYPES.get(file.mimetype);
    if (!validateSignature || !validateSignature(file.buffer)) {
      throw new BadRequestException(
        'Only valid JPEG, PNG, and WebP image files are allowed.',
      );
    }

    const credentials = this.getCloudinaryCredentials();
    cloudinary.config(credentials);
    const result = await new Promise<UploadApiResponse>((resolve, reject) => {
      cloudinary.uploader
        .upload_stream(
          {
            folder: `easymenu/${hotelId || 'admin'}`,
            resource_type: 'image',
            transformation: [{ quality: 'auto', fetch_format: 'auto' }],
          },
          (error, uploadResult) => {
            if (error) {
              reject(error);
              return;
            }
            if (!uploadResult) {
              reject(new Error('Cloudinary returned no upload result.'));
              return;
            }
            resolve(uploadResult);
          },
        )
        .end(file.buffer);
    });

    return {
      url: result.secure_url,
      filename: result.public_id,
      size: file.size,
      mimeType: file.mimetype,
    };
  }

  async deleteImage(
    hotelId: string | null,
    isSuperAdmin: boolean,
    input: { publicId?: string; filename?: string; url?: string },
  ) {
    const suppliedValue = input.publicId || input.filename || input.url;
    if (!suppliedValue) {
      throw new BadRequestException(
        'A publicId, filename, or Cloudinary URL is required.',
      );
    }

    const publicId = this.getPublicId(suppliedValue);
    if (!publicId) {
      return {
        filename: suppliedValue,
        message: 'External image URL; no Cloudinary deletion was needed.',
      };
    }

    if (
      !isSuperAdmin &&
      (!hotelId || !publicId.startsWith(`easymenu/${hotelId}/`))
    ) {
      throw new ForbiddenException(
        'You can only delete images belonging to your hotel.',
      );
    }

    cloudinary.config(this.getCloudinaryCredentials());
    await cloudinary.uploader.destroy(publicId);
    return { filename: publicId, message: 'Image deleted.' };
  }

  private getPublicId(value: string): string | null {
    let parsedUrl: URL;
    if (!/^https?:\/\//i.test(value)) {
      return value;
    }

    try {
      parsedUrl = new URL(value);
    } catch {
      return null;
    }

    if (!parsedUrl.hostname.endsWith('.cloudinary.com')) {
      return null;
    }

    const pathParts = parsedUrl.pathname.split('/').filter(Boolean);
    const uploadIndex = pathParts.findIndex(
      (part, index) => part === 'upload' && pathParts[index - 1] === 'image',
    );
    if (uploadIndex === -1) return null;

    const assetParts = pathParts.slice(uploadIndex + 1);
    const versionIndex = assetParts.findIndex((part) => /^v\d+$/.test(part));
    if (versionIndex !== -1) {
      assetParts.splice(0, versionIndex + 1);
    } else if (assetParts[0]?.includes(',')) {
      assetParts.shift();
    }

    const assetPath = assetParts.join('/');
    return assetPath.replace(/\.[^.]+$/, '') || null;
  }

  private getCloudinaryCredentials() {
    const cloudName = this.configService.get<string>('CLOUDINARY_CLOUD_NAME');
    const apiKey = this.configService.get<string>('CLOUDINARY_API_KEY');
    const apiSecret = this.configService.get<string>('CLOUDINARY_API_SECRET');
    const missing = [
      !cloudName && 'CLOUDINARY_CLOUD_NAME',
      !apiKey && 'CLOUDINARY_API_KEY',
      !apiSecret && 'CLOUDINARY_API_SECRET',
    ].filter(Boolean);

    if (missing.length) {
      throw new InternalServerErrorException(
        `Cloudinary is not configured. Missing: ${missing.join(', ')}.`,
      );
    }

    return {
      cloud_name: cloudName,
      api_key: apiKey,
      api_secret: apiSecret,
    };
  }
}
