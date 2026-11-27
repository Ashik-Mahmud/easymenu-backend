import { Module } from '@nestjs/common';
import { ActivityLogInterceptor } from '../../common/interceptors/activity-log.interceptor';
import { PrismaModule } from '../../prisma/prisma.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { PublicMenuController } from './public-menu.controller';
import { PublicMenuService } from './public-menu.service';

@Module({
  imports: [PrismaModule, RealtimeModule],
  controllers: [PublicMenuController],
  providers: [PublicMenuService, ActivityLogInterceptor],
})
export class PublicMenuModule {}
