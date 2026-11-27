import { Module } from '@nestjs/common';
import { ActivityLogInterceptor } from '../../common/interceptors/activity-log.interceptor';
import { PrismaModule } from '../../prisma/prisma.module';
import { RealtimeModule } from '../realtime/realtime.module';
import { TablesController } from './tables.controller';
import { TablesService } from './tables.service';

@Module({
  imports: [PrismaModule, RealtimeModule],
  controllers: [TablesController],
  providers: [TablesService, ActivityLogInterceptor],
})
export class TablesModule {}
