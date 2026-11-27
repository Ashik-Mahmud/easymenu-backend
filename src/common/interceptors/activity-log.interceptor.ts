// activity-log.interceptor.ts
import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { Observable } from 'rxjs';
import { tap } from 'rxjs/operators';
import { PrismaService } from '../../prisma/prisma.service';
import { ACTIVITY_LOG_KEY, ActivityLogOptions } from '../decorators/activity-log.decorator';

@Injectable()
export class ActivityLogInterceptor implements NestInterceptor {
    constructor(
        private readonly reflector: Reflector,
        private readonly prismaService: PrismaService,
    ) { }

    intercept(context: ExecutionContext, next: CallHandler): Observable<any> {
        const request = context.switchToHttp().getRequest();

        const options = this.reflector.get<ActivityLogOptions>(
            ACTIVITY_LOG_KEY,
            context.getHandler(),
        );

        if (!options) {
            return next.handle();
        }

        return next.handle().pipe(
            tap(async (responseData) => {

                const payload = responseData?.data ?? responseData;

                let userId = request.user?.id ?? request.user?.sub;
                let hotelId = request.user?.hotelId;

                if (!userId && payload?.user) {
                    userId = payload.user.id;
                    hotelId = payload.user.hotelId ?? payload.hotel?.id;
                }

                if (!userId) return;

                try {

                    const finalDetails =
                        typeof options.details === 'function'
                            ? options.details(request, responseData)
                            : options.details;

                    const finalRecordId =
                        typeof options.recordId === 'function'
                            ? options.recordId(request, responseData)
                            : options.recordId;

                    const forwarded = request.headers['x-forwarded-for'];
                    const ipAddress =
                        (Array.isArray(forwarded) ? forwarded[0] : forwarded?.split(',')[0]?.trim()) ||
                        request.ip ||
                        null;
                    await this.prismaService.activityLog.create({
                        data: {
                            userId,
                            hotelId: hotelId || null,
                            action: options.action,
                            entityType: options.entityType,
                            entityId: finalRecordId ?? null,
                            details: finalDetails,
                            ipAddress,
                        },
                    });
                } catch (error) {
                    console.error('Activity Log Persistence Failed:', error);
                }
            }),
        );
    }
}