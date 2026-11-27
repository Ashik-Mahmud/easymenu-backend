import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { map, Observable } from 'rxjs';

@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const response = context.switchToHttp().getResponse();

    return next.handle().pipe(
      map((result: unknown) => {
        const payload =
          result && typeof result === 'object'
            ? (result as { message?: unknown; data?: unknown })
            : undefined;

        return {
          success: true,
          statusCode: response.statusCode,
          message:
            typeof payload?.message === 'string'
              ? payload.message
              : 'Request successful',
          data:
            payload && Object.prototype.hasOwnProperty.call(payload, 'data')
              ? payload.data
              : result,
          timestamp: new Date().toISOString(),
        };
      }),
    );
  }
}