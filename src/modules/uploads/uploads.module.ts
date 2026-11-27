import { Module } from '@nestjs/common';
import { ActivityLogInterceptor } from '../../common/interceptors/activity-log.interceptor';
import { UploadsController } from './uploads.controller';
import { UploadsService } from './uploads.service';

@Module({
  controllers: [UploadsController],
  providers: [UploadsService, ActivityLogInterceptor],
})
export class UploadsModule {}
