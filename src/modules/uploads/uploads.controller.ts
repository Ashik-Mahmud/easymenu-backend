import {
  BadRequestException,
  Controller,
  Delete,
  HttpCode,
  HttpStatus,
  Post,
  UploadedFile,
  UseInterceptors,
  Body,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import {
  ApiBearerAuth,
  ApiConsumes,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiResponse,
  ApiTags,
  ApiBody,
} from '@nestjs/swagger';
import { LogAction, Role } from '@prisma/client';
import { ActivityLogInterceptor } from '../../common/interceptors/activity-log.interceptor';
import { LogActivity } from '../../common/decorators/activity-log.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Roles } from '../../common/decorators/roles.decorator';
import { JwtPayload } from '../auth/auth.types';
import { DeleteImageDto } from './dto/delete-image.dto';
import { UploadsService } from './uploads.service';

const MAX_IMAGE_SIZE = 2 * 1024 * 1024;
const IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

@ApiTags('Uploads')
@ApiBearerAuth('JWT-auth')
@Controller('uploads')
export class UploadsController {
  constructor(private readonly uploadsService: UploadsService) {}

  @Post('image')
  @Roles(Role.SUPER_ADMIN, Role.OWNER, Role.MANAGER)
  @UseInterceptors(
    FileInterceptor('file', {
      storage: memoryStorage(),
      limits: { fileSize: MAX_IMAGE_SIZE },
      fileFilter: (_request, file, callback) => {
        if (!IMAGE_TYPES.has(file.mimetype)) {
          callback(
            new BadRequestException(
              'Only JPEG, PNG, and WebP image files are allowed.',
            ),
            false,
          );
          return;
        }
        callback(null, true);
      },
    }),
    ActivityLogInterceptor,
  )
  @LogActivity({
    action: LogAction.CREATE,
    entityType: 'Image',
    details: (_request, response) => {
      const data = response?.data ?? response;
      return `Image ${data?.filename ?? 'uploaded'}.`;
    },
    recordId: (_request, response) => (response?.data ?? response)?.filename,
  })
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      properties: { file: { type: 'string', format: 'binary' } },
      required: ['file'],
    },
  })
  @ApiOperation({ summary: 'Upload an image (maximum 2 MB)' })
  @ApiCreatedResponse({ description: 'Image uploaded.' })
  @ApiResponse({ status: 400, description: 'Invalid or oversized image.' })
  @ApiResponse({ status: 413, description: 'Image exceeds the 2 MB limit.' })
  uploadImage(
    @CurrentUser() user: JwtPayload,
    @UploadedFile() file?: Express.Multer.File,
  ) {
    return this.uploadsService.saveImage(user.hotelId, file);
  }

  @Delete('image')
  @Roles(Role.SUPER_ADMIN, Role.OWNER, Role.MANAGER)
  @UseInterceptors(ActivityLogInterceptor)
  @LogActivity({
    action: LogAction.DELETE,
    entityType: 'Image',
    details: (_request, response) => {
      const data = response?.data ?? response;
      return `Image ${data?.filename ?? 'deleted'}.`;
    },
    recordId: (_request, response) => (response?.data ?? response)?.filename,
  })
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Delete an image uploaded by this account' })
  @ApiOkResponse({ description: 'Image deleted.' })
  @ApiResponse({ status: 400, description: 'Invalid image identifier.' })
  @ApiResponse({ status: 403, description: 'Image belongs to another hotel.' })
  deleteImage(@CurrentUser() user: JwtPayload, @Body() dto: DeleteImageDto) {
    return this.uploadsService.deleteImage(
      user.hotelId,
      user.role === Role.SUPER_ADMIN,
      dto,
    );
  }
}
