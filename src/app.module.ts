import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { ThrottlerModule } from '@nestjs/throttler';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { SubscriptionGuard } from './common/guards/subscription.guard';
import { appConfig } from './config/app-config';
import { appEnvSchema } from './config/app-config.schema';
import { AccountingModule } from './modules/accounting/accounting.module';
import { AuthModule } from './modules/auth/auth.module';
import { DashboardModule } from './modules/dashboard/dashboard.module';
import { HealthModule } from './modules/health/health.module';
import { HotelsModule } from './modules/hotels/hotels.module';
import { HrModule } from './modules/hr/hr.module';
import { MenuModule } from './modules/menu/menu.module';
import { OrdersModule } from './modules/orders/orders.module';
import { PublicMenuModule } from './modules/public-menu/public-menu.module';
import { RealtimeModule } from './modules/realtime/realtime.module';
import { SubscriptionsModule } from './modules/subscriptions/subscriptions.module';
import { TablesModule } from './modules/tables/tables.module';
import { UploadsModule } from './modules/uploads/uploads.module';
import { PrismaModule } from './prisma/prisma.module';

@Module({
  imports: [
    ThrottlerModule.forRoot({
      throttlers: [
        {
          ttl: appConfig.throttler.ttlMs,
          limit: appConfig.throttler.limit,
        },
      ],
    }),
    ConfigModule.forRoot({
      isGlobal: true,
      validate: (config) => appEnvSchema.parse(config),
    }),
    PrismaModule,
    AuthModule,
    RealtimeModule,
    HotelsModule,
    SubscriptionsModule,
    TablesModule,
    MenuModule,
    PublicMenuModule,
    OrdersModule,
    AccountingModule,
    HrModule,
    UploadsModule,
    DashboardModule,
    HealthModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: SubscriptionGuard },
  ],
})
export class AppModule {}
