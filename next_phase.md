Now we are moving to Phase 2 of the "EasyMenu" NestJS backend. We want an enterprise-grade, high-DX modular architecture with Swagger/OpenAPI documentation, standardized API responses, global Prisma exception handling, and a complete Auth & Multi-Tenant Onboarding module.

Please execute the following tasks step-by-step:

1. INSTALL SWAGGER & CONFIGURE CLI PLUGIN
- Install @nestjs/swagger.
- Update nest-cli.json to add "@nestjs/swagger" under compilerOptions.plugins (with classValidatorShim: true, introspectComments: true) so DTOs are automatically documented in Swagger with minimal boilerplate.
- Create src/config/swagger.config.ts exporting a setupSwagger(app: INestApplication) function:
  - Title: "EasyMenu SaaS API"
  - Description: "স্ক্যান করুন, অর্ডার দিন, হিসাব রাখুন সহজে! | Smart QR Ordering & Complete Hotel Management API"
  - Version: "1.0"
  - Add Bearer JWT Auth ("JWT-auth")
  - Serve Swagger UI at /api/docs with swaggerOptions: { persistAuthorization: true, docExpansion: 'none', filter: true, showRequestDuration: true }.

2. HIGH-DX COMMON LAYER (src/common/)
Create clean, reusable files inside src/common/:
- src/common/interceptors/response.interceptor.ts: Wraps all successful responses into { success: true, statusCode, message, data, timestamp }.
- src/common/filters/all-exceptions.filter.ts: Catches HttpException and PrismaClientKnownRequestError (map P2002 -> 409 Conflict with clean field message, P2025 -> 404 Not Found, P2003 -> 400 Bad Request) and returns { success: false, statusCode, message, error, path, timestamp }.
- src/common/dto/pagination.dto.ts: Reusable query DTO with optional page (default 1), limit (default 20), and search string, decorated with class-validator and Swagger examples.
- src/common/decorators/public.decorator.ts: @Public() metadata decorator.
- src/common/decorators/roles.decorator.ts: @Roles(...roles: Role[]) metadata decorator.
- src/common/decorators/current-user.decorator.ts: @CurrentUser() parameter decorator returning typed JwtPayload from request.user.
- src/common/guards/jwt-auth.guard.ts: Extends AuthGuard('jwt'), respects @Public().
- src/common/guards/roles.guard.ts: Checks @Roles() against request.user.role (SUPER_ADMIN bypasses or is checked explicitly).
- src/common/guards/subscription.guard.ts: For tenant users (non-SUPER_ADMIN, non-@Public()), verifies that the user's hotel has an active or trialing Subscription whose endDate is in the future; otherwise throws 403 Forbidden ("Subscription expired. Please renew your plan.").

3. UPDATE src/main.ts
- Set global prefix: app.setGlobalPrefix('api/v1').
- Register global ValidationPipe ({ whitelist: true, forbidNonWhitelisted: true, transform: true }).
- Register global ResponseInterceptor and AllExceptionsFilter.
- Call setupSwagger(app).
- Log the running server URL and Swagger docs URL (http://localhost:<PORT>/api/docs) on startup.

4. BUILD MODULAR AUTH & ONBOARDING MODULE (src/modules/auth/)
Follow this exact clean file structure inside src/modules/auth/:
- auth.types.ts (define JwtPayload: { sub: string; hotelId: string | null; role: Role; phone: string })
- dto/register-hotel.dto.ts (hotelName, slogan?, hotelPhone, address?, ownerName, ownerPhone, email?, password — with class-validator rules & Swagger @ApiProperty examples)
- dto/login.dto.ts (phone, password — with Swagger examples)
- strategies/jwt.strategy.ts (extracts Bearer token, validates user exists and isActive, attaches JwtPayload to request.user)
- auth.service.ts:
  - registerHotel(dto): Uses prisma.$transaction to:
    1) Generate a unique URL-safe slug from hotelName.
    2) Create the Hotel.
    3) Create the OWNER User with bcrypt-hashed password.
    4) Find the "Free Trial" SubscriptionPlan and create a Subscription with status TRIALING, startDate = now, endDate = now + 14 days.
    5) Log an ActivityLog entry ("HOTEL_REGISTERED").
    6) Return accessToken + user + hotel + subscription summary.
  - login(dto): Validates phone + bcrypt password, checks user.isActive and hotel.isActive (if tenant user), returns accessToken + user profile.
  - getMe(userId): Returns current user (excluding password) along with hotel and active subscription details.
- auth.controller.ts:
  - Decorated with @ApiTags('Auth')
  - POST /auth/register-hotel (@Public(), @ApiOperation)
  - POST /auth/login (@Public(), @ApiOperation)
  - GET /auth/me (@ApiBearerAuth('JWT-auth'), returns logged-in user + hotel + subscription)
- auth.module.ts: Imports PassportModule, JwtModule.registerAsync (using ConfigService for JWT_SECRET and JWT_EXPIRES_IN), exports AuthService & JwtModule.
- Register AuthModule in AppModule, and apply JwtAuthGuard & RolesGuard globally via APP_GUARD in AppModule so every route is secure by default unless marked @Public().

5. VERIFICATION
- Run npm run build and verify zero TypeScript errors.
- Confirm that Swagger docs are properly configured at /api/docs.