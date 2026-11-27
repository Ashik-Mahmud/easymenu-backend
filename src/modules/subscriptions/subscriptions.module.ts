import { Module } from '@nestjs/common';
import { ActivityLogInterceptor } from '../../common/interceptors/activity-log.interceptor';
import { PrismaModule } from '../../prisma/prisma.module';
import { SubscriptionsController } from './subscriptions.controller';
import { SubscriptionsService } from './subscriptions.service';

@Module({
  imports: [PrismaModule],
  controllers: [SubscriptionsController],
  providers: [SubscriptionsService, ActivityLogInterceptor],
})
export class SubscriptionsModule {}
