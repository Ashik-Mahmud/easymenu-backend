We are finalizing the "EasyMenu" multi-tenant SaaS backend (NestJS, PostgreSQL, Prisma, Swagger) for production launch.
All core CRUD modules are already built. DO NOT modify our finalized `register-hotel` endpoint or `ActivityLogInterceptor`.
Follow our exact GOLDEN REFERENCE PATTERN everywhere:
- Strict multi-tenancy (`hotelId` always from `@CurrentUser()` for non-SUPER_ADMIN).
- Clean input normalization (`.trim()` required strings/phones; convert optional empty strings to `null` via `|| null`).
- Explicit Prisma `select` on User queries (never expose `password`).
- `@UseInterceptors(ActivityLogInterceptor)` + `@LogActivity({ action, entityType, recordId, details })` on all mutating routes, always unwrapping with `const data = res?.data ?? res;`.
- Complete Swagger decorators (`@ApiTags`, `@ApiBearerAuth('JWT-auth')`, `@ApiOperation`, `@ApiOkResponse`/`@ApiCreatedResponse`, error `@ApiResponse` statuses, no duplicate 201 decorators).
- Zero `console.log` statements anywhere.

Please implement the following 7 production modules/updates step-by-step, handling all listed edge cases:

================================================================
1. PRISMA SCHEMA UPDATES (`prisma/schema.prisma`)
================================================================
- Add `enum OrderType { DINE_IN, TAKEAWAY }`.
- Update `Order` model:
  - Add `orderType OrderType @default(DINE_IN)`.
  - Make `tableId String?` and `table Table?` OPTIONAL so TAKEAWAY/parcel orders don't require a table.
  - Add optional `customerName String?` and `customerPhone String?` (never required for QR dine-in orders to keep friction zero).
- Add `OtpCode` model (for future SMS OTP password reset without requiring Redis):
  - `id` (uuid), `phone` (String), `codeHash` (String), `expiresAt` (DateTime), `usedAt` (DateTime?), `createdAt` (default now). Add `@@index([phone])`.
- Add `refreshTokenHash String?` to `User` model (for secure refresh token rotation).

================================================================
2. MANUAL POS, TAKEAWAY & RUNNING ORDER UPDATES (`orders` & `public-menu`)
================================================================
- Update `POST /public/orders/:qrToken`:
  - Accept optional `customerName` and `customerPhone` in DTO (trim & `|| null`).
  - Always set `orderType = OrderType.DINE_IN`.
- Add `POST /orders` (Roles: OWNER, MANAGER, WAITER) — Manual POS & Takeaway Order:
  - Accepts `orderType` (`DINE_IN` or `TAKEAWAY`), optional `tableId`, optional `customerName`, `customerPhone`, `customerNote`, and `items[]`.
  - Edge Cases:
    - If `orderType === DINE_IN`, `tableId` is REQUIRED and must belong to the user's `hotelId` and be `isActive: true`.
    - If `orderType === TAKEAWAY`, `tableId` must be `null`.
    - Validate all `menuItemId`s belong to `hotelId`, `deletedAt: null`, and `isAvailable: true`.
    - Calculate `subTotal`, `vatAmount`, `grandTotal` strictly on the server inside `$transaction`; generate daily sequential `invoiceNumber`; mark table `isOccupied = true` if `DINE_IN`.
- Add `POST /orders/:id/items` (Roles: OWNER, MANAGER, WAITER) — Add items to a running order:
  - Edge Cases:
    - Verify order belongs to `hotelId`.
    - Reject (`BadRequestException`) if order `status` is `COMPLETED` or `CANCELLED`, or if `paymentStatus === PAID`.
    - Validate new items are available & belong to `hotelId`.
    - Inside `$transaction`, add `OrderItem` rows (or increment quantity if same `menuItemId` exists) and recalculate `subTotal`, `vatAmount` (using hotel's `vatPercentage`), and `grandTotal` (preserving existing `discount`, ensuring `grandTotal >= 0`).
- Update `PATCH /orders/:id/payment`:
  - Edge Case: Only free the table (`isOccupied = false`) if `order.tableId` is NOT null AND no other `UNPAID` non-cancelled orders exist on that same table.

================================================================
3. REAL-TIME SOCKET.IO GATEWAY (`src/modules/realtime/`)
================================================================
- Install `@nestjs/websockets`, `@nestjs/platform-socket.io`, `socket.io` if not already installed.
- Create `RealtimeModule` and `RealtimeGateway` (namespace `/realtime`, CORS enabled):
  - Staff Connection: Verify JWT from `client.handshake.auth?.token` or `Authorization` header. If valid and has `hotelId`, join room `hotel:${hotelId}`. Disconnect invalid staff tokens safely without crashing the server.
  - Customer Tracking: Expose `@SubscribeMessage('join:order')` accepting `{ orderId }` so customers can join `order:${orderId}` for live status updates (do NOT allow public sockets to join `hotel:*` rooms).
- Helper methods on `RealtimeGateway`:
  - `emitNewOrder(hotelId, order)` -> emits `order:created` to `hotel:${hotelId}`.
  - `emitOrderUpdated(hotelId, order)` -> emits `order:updated` to `hotel:${hotelId}` AND `order:${order.id}`.
  - `emitServiceRequest(hotelId, request)` -> emits `service-request:created` to `hotel:${hotelId}`.
  - `emitServiceRequestResolved(hotelId, request)` -> emits `service-request:resolved` to `hotel:${hotelId}`.
- Wire `RealtimeGateway` into `PublicMenuService` and `OrdersService` so events fire automatically after DB writes succeed.

================================================================
4. IMAGE UPLOADS (`src/modules/uploads/`)
================================================================
- Install `@nestjs/platform-express` / `multer` + `@types/multer` if needed.
- Create `UploadsModule`, `UploadsController`, `UploadsService`:
  - `POST /uploads/image` (Roles: SUPER_ADMIN, OWNER, MANAGER):
    - Accept `multipart/form-data` (`file` field) with Swagger `@ApiConsumes('multipart/form-data')`.
    - Strict validation: allow ONLY `image/jpeg`, `image/png`, `image/webp`; max file size 2MB.
    - Save cleanly to local `./uploads/<hotelId>/` directory (serve statically via `/uploads`) AND structure `UploadsService` with a clean `// TODO: Swap with Cloudinary / S3 / R2 in production` comment so switching to cloud storage later takes 5 minutes.
    - Return `{ url, filename, size, mimeType }`.
  - `DELETE /uploads/image` (Roles: SUPER_ADMIN, OWNER, MANAGER): Safely delete an uploaded file (prevent path traversal attacks by validating filename/path stays inside uploads dir).

================================================================
5. DASHBOARD ANALYTICS (`src/modules/dashboard/`)
================================================================
- `GET /dashboard/overview` (Roles: OWNER, MANAGER):
  - Scoped strictly to `hotelId`.
  - Return:
    - `todaySales` (sum of `grandTotal` for `PAID` orders created today)
    - `todayOrdersCount` & `activeOrdersCount` (`PENDING`, `CONFIRMED`, `PREPARING`, `SERVED`)
    - `tablesSummary`: `{ total, occupied, available }`
    - `topSellingItems`: Top 5 menu items by quantity sold (last 30 days, non-cancelled orders)
    - `revenueTrend`: Daily paid sales for the last 7 days (or `?days=30` query param, capped at 90).
- `GET /dashboard/super-admin` (Roles: SUPER_ADMIN):
  - Return:
    - `totalHotels`, `activeHotels`
    - `subscriptionsByStatus` (counts of TRIALING, ACTIVE, EXPIRED, etc.)
    - `estimatedMRR` (sum of active subscriptions' monthly equivalent)
    - `expiringTrials` (hotels whose `TRIALING` subscription `endDate` is within the next 3 days).

================================================================
6. AUTH ENHANCEMENTS & SMS OTP STUB (`src/modules/auth/` & `src/common/services/sms.service.ts`)
================================================================
- Create `src/common/services/sms.service.ts` (`SmsService`):
  - Method `async sendOtp(phone: string, otp: string): Promise<void>`:
    - Leave the actual SMS gateway HTTP call EMPTY with a clear `// TODO: Integrate Bangladeshi SMS Gateway (e.g., SSL Wireless / BulkSMSBD / GreenWeb) here` comment.
    - Do NOT throw an error; just return cleanly so the flow works end-to-end while I wire up the SMS provider later.
- Add to `AuthController` & `AuthService`:
  - `PATCH /auth/change-password` (Authenticated): Verify `currentPassword`, hash `newPassword` (bcrypt 12) outside transaction, update password & clear `refreshTokenHash`.
  - `POST /auth/refresh-token` (`@Public()`, `@Throttle`): Validate refresh token against user's stored `refreshTokenHash`, rotate and return new `{ accessToken, refreshToken }`. (Also update `login` and `register-hotel` response or provide refreshToken cleanly without breaking existing `register-hotel` contract—if `register-hotel` must remain untouched, add `refreshToken` on `login` and `refresh-token`).
  - `POST /auth/forgot-password` (`@Public()`, `@Throttle({ default: { limit: 3, ttl: 60000 } })`):
    - Accepts `{ phone }`. Trim phone.
    - Always return a generic success message (`"If an account exists with this phone number, an OTP has been sent."`) to prevent phone number enumeration.
    - If active user exists: generate a 6-digit numeric OTP, hash it with bcrypt, store in `OtpCode` with 5-minute expiry (invalidate previous unused OTPs for that phone), and call `this.smsService.sendOtp(phone, otp)`.
  - `POST /auth/reset-password` (`@Public()`, `@Throttle({ default: { limit: 5, ttl: 60000 } })`):
    - Accepts `{ phone, otp, newPassword }`.
    - Verify latest unused, non-expired `OtpCode` matches via `bcrypt.compare`.
    - In `$transaction`, mark `OtpCode.usedAt = new Date()`, update user's hashed password, and clear `refreshTokenHash`.

================================================================
7. SUBSCRIPTION GUARD ACTIVATION & HEALTH CHECK
================================================================
- Ensure `SubscriptionGuard` is properly applied to tenant-scoped routes (or globally via `APP_GUARD` after `JwtAuthGuard` & `RolesGuard`) with clean bypasses for:
  - `@Public()` routes
  - `SUPER_ADMIN` users
  - `/auth/*` and `/subscriptions/*` routes (so expired hotels can still log in, view their status, and renew their subscription).
- Create `HealthController` (`GET /health`, `@Public()`, `@ApiTags('Health')`):
  - Runs `await this.prisma.$queryRaw\`SELECT 1\`` and returns `{ status: 'ok', database: 'connected', uptime: process.uptime(), timestamp }`.

================================================================
8. FINAL VERIFICATION
================================================================
- Register all new modules (`RealtimeModule`, `UploadsModule`, `DashboardModule`) in `AppModule`.
- Run `npx prisma format`, `npx prisma generate`, and `npm run build`.
- Fix any TypeScript or Prisma errors until the build passes with 0 errors.
- Remind me to run `npx prisma migrate dev --name add_production_features` once done.