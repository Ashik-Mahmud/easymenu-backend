import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { Response } from 'express';
import { MulterError } from 'multer';

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  catch(exception: unknown, host: ArgumentsHost): void {
    const response = host.switchToHttp().getResponse<Response>();
    const request = host.switchToHttp().getRequest<{ url: string }>();
    let statusCode = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = 'Internal server error';
    let error = 'InternalServerError';

    if (exception instanceof HttpException) {
      statusCode = exception.getStatus();
      error = exception.name;
      const exceptionResponse = exception.getResponse();
      if (typeof exceptionResponse === 'string') {
        message = exceptionResponse;
      } else {
        const responseBody = exceptionResponse as { message?: unknown };
        if (typeof responseBody.message === 'string') {
          message = responseBody.message;
        } else if (Array.isArray(responseBody.message)) {
          message = responseBody.message.join(', ');
        }
      }
    } else if (exception instanceof MulterError) {
      statusCode =
        exception.code === 'LIMIT_FILE_SIZE'
          ? HttpStatus.PAYLOAD_TOO_LARGE
          : HttpStatus.BAD_REQUEST;
      error = exception.code;
      message =
        exception.code === 'LIMIT_FILE_SIZE'
          ? 'Uploaded file exceeds the 2 MB limit.'
          : 'Invalid multipart upload.';
    } else if (exception instanceof Prisma.PrismaClientKnownRequestError) {
      error = 'PrismaError';

      switch (exception.code) {
        case 'P2002': {
          statusCode = HttpStatus.CONFLICT;
          const target = exception.meta?.target;
          const fields = Array.isArray(target)
            ? target.filter(
                (field): field is string => typeof field === 'string',
              )
            : [];
          message = fields.length
            ? `A record with this ${fields.join(', ')} already exists`
            : 'A record with this value already exists';
          break;
        }
        case 'P2025':
          statusCode = HttpStatus.NOT_FOUND;
          message = 'The requested record was not found';
          break;
        case 'P2003':
          statusCode = HttpStatus.BAD_REQUEST;
          message = 'A related record does not exist';
          break;
        default:
          message = 'A database request failed';
      }
    }

    response.status(statusCode).json({
      success: false,
      statusCode,
      message,
      error,
      path: request.url,
      timestamp: new Date().toISOString(),
    });
  }
}
