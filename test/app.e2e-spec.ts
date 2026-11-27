import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { JwtService } from '@nestjs/jwt';
import { Role } from '@prisma/client';
import { AppModule } from './../src/app.module';
import { ResponseInterceptor } from '../src/common/interceptors/response.interceptor';
import { setupSwagger } from '../src/config/swagger.config';
import { PrismaService } from '../src/prisma/prisma.service';

describe('AppController (e2e)', () => {
  let app: INestApplication<App>;

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalInterceptors(new ResponseInterceptor());
    setupSwagger(app);
    await app.init();
  });

  afterEach(async () => {
    await app.close();
  });

  it('/api/v1 (GET)', () => {
    return request(app.getHttpServer())
      .get('/api/v1')
      .expect(200)
      .expect(({ body }) => {
        expect(body).toMatchObject({
          success: true,
          statusCode: 200,
          data: 'Hello from EasyMenu API!',
        });
      });
  });

  it('serves the Swagger UI at /api/docs', () => {
    return request(app.getHttpServer()).get('/api/docs').expect(200);
  });

  it('registers the requested API modules', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/docs-json')
      .expect(200);
    const document = JSON.parse(response.text) as {
      paths: Record<string, unknown>;
    };

    for (const path of [
      '/api/v1/hotels/me',
      '/api/v1/subscriptions/renew',
      '/api/v1/public/orders/{qrToken}',
      '/api/v1/hr/staff',
    ]) {
      expect(Object.prototype.hasOwnProperty.call(document.paths, path)).toBe(
        true,
      );
    }
  });

  it('returns a 403 promptly when an owner calls a super-admin endpoint', async () => {
    const userId = 'c32ed4e8-a951-4b9e-98ec-925d4c61cb12';
    const hotelId = '781f4069-23d0-41f2-b965-93372c857288';
    const prisma = app.get(PrismaService);
    jest.spyOn(prisma.user, 'findFirst').mockResolvedValue({
      id: userId,
      hotelId,
      phone: '+8801712345678',
      role: Role.OWNER,
      hotel: { isActive: true, deletedAt: null },
    } as never);

    const token = app.get(JwtService).sign({
      sub: userId,
      hotelId,
      role: Role.OWNER,
      phone: '+8801712345678',
    });
    const response = await request(app.getHttpServer())
      .get('/api/v1/hotels')
      .set('Authorization', `Bearer ${token}`)
      .timeout({ response: 2000 })
      .expect(403);
    const payload = JSON.parse(response.text) as {
      statusCode: number;
      message: string;
    };

    expect(payload).toMatchObject({
      statusCode: 403,
      message: 'You do not have permission to access this resource.',
    });
  });
});
