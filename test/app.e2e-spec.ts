import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication } from '@nestjs/common';
import * as request from 'supertest';
import { App } from 'supertest/types';
import { AppModule } from './../src/app.module';
import { ResponseInterceptor } from '../src/common/interceptors/response.interceptor';
import { setupSwagger } from '../src/config/swagger.config';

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
});
