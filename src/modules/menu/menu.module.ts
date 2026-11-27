import { Module } from '@nestjs/common';
import { ActivityLogInterceptor } from '../../common/interceptors/activity-log.interceptor';
import { PrismaModule } from '../../prisma/prisma.module';
import { MenuController } from './menu.controller';
import { MenuService } from './menu.service';

@Module({
  imports: [PrismaModule],
  controllers: [MenuController],
  providers: [MenuService, ActivityLogInterceptor],
})
export class MenuModule {}
