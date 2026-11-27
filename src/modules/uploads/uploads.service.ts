import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, unlink, writeFile } from 'node:fs/promises';
import { basename, relative, resolve, sep } from 'node:path';

const MAX_FILE_SIZE = 2 * 1024 * 1024;
const MIME_TYPES = new Map([
  [
    'image/jpeg',
    {
      extension: 'jpg',
      signature: (buffer: Buffer) =>
        buffer.length >= 3 &&
        buffer[0] === 0xff &&
        buffer[1] === 0xd8 &&
        buffer[2] === 0xff,
    },
  ],
  [
    'image/png',
    {
      extension: 'png',
      signature: (buffer: Buffer) =>
        buffer.length >= 8 &&
        buffer
          .subarray(0, 8)
          .equals(
            Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
          ),
    },
  ],
  [
    'image/webp',
    {
      extension: 'webp',
      signature: (buffer: Buffer) =>
        buffer.length >= 12 &&
        buffer.toString('ascii', 0, 4) === 'RIFF' &&
        buffer.toString('ascii', 8, 12) === 'WEBP',
    },
  ],
]);

@Injectable()
export class UploadsService {
  private readonly uploadsRoot = resolve(process.cwd(), 'uploads');

  // TODO: Swap with Cloudinary / S3 / R2 in production.
  async saveImage(hotelId: string | null, file?: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('An image file is required.');
    }
    if (file.size > MAX_FILE_SIZE) {
      throw new BadRequestException('Image files must be 2 MB or smaller.');
    }

    const type = MIME_TYPES.get(file.mimetype);
    if (!type || !type.signature(file.buffer)) {
      throw new BadRequestException(
        'Only valid JPEG, PNG, and WebP image files are allowed.',
      );
    }

    const scope = this.scopeDirectory(hotelId);
    const directory = resolve(this.uploadsRoot, scope);
    const filename = `${randomUUID()}.${type.extension}`;
    const destination = resolve(directory, filename);
    this.assertInside(directory, destination);

    await mkdir(directory, { recursive: true });
    await writeFile(destination, file.buffer, { flag: 'wx' });

    return {
      url: `/uploads/${scope}/${filename}`,
      filename,
      size: file.size,
      mimeType: file.mimetype,
    };
  }

  async deleteImage(hotelId: string | null, filename: string) {
    if (filename !== basename(filename)) {
      throw new BadRequestException('Invalid image filename.');
    }
    const scope = this.scopeDirectory(hotelId);
    const directory = resolve(this.uploadsRoot, scope);
    const destination = resolve(directory, filename);
    this.assertInside(directory, destination);

    try {
      await unlink(destination);
    } catch (error: unknown) {
      if (
        error instanceof Error &&
        'code' in error &&
        error.code === 'ENOENT'
      ) {
        throw new NotFoundException('Image not found.');
      }
      throw error;
    }
    return { filename, message: 'Image deleted.' };
  }

  private scopeDirectory(hotelId: string | null): string {
    if (!hotelId) return 'platform';
    if (
      !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
        hotelId,
      )
    ) {
      throw new BadRequestException('Invalid hotel upload scope.');
    }
    return hotelId;
  }

  private assertInside(parent: string, target: string): void {
    const pathFromParent = relative(parent, target);
    if (
      !pathFromParent ||
      pathFromParent === '..' ||
      pathFromParent.startsWith(`..${sep}`) ||
      resolve(parent, pathFromParent) !== target
    ) {
      throw new BadRequestException('Invalid image path.');
    }
  }
}
