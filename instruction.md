We have already finalized and fixed our `register-hotel` endpoint (in `AuthController` and `AuthService`) along with `ActivityLogInterceptor`. Treat `register-hotel` as our **GOLDEN REFERENCE PATTERN** for this entire NestJS + Prisma + PostgreSQL "EasyMenu" SaaS backend.

DO NOT modify `register-hotel` or `ActivityLogInterceptor`.
Instead, I want you to:
1) Refactor/replace all other existing endpoints (e.g., `login`, `getMe`, and any other existing module routes) so they strictly match the exact same coding style, decorators, security, and Swagger structure as `register-hotel`.
2) Build all remaining/additional API modules following the EXACT same pattern.

================================================================
REFERENCE PATTERN TO FOLLOW (MATCH `register-hotel` EVERYWHERE)
================================================================
1. Controller Pattern:
   - Clean JSDoc comment above each endpoint.
   - Proper decorators: `@ApiTags(...)`, `@ApiBearerAuth('JWT-auth')` (unless `@Public()`), `@Roles(...)`.
   - Rate limiting (`@UseGuards(ThrottlerGuard)` + `@Throttle(...)`) on sensitive/public write routes (`login`, `public/orders`, `public/service-requests`).
   - Activity logging on all mutating routes (`POST`, `PATCH`, `DELETE`) using `@UseInterceptors(ActivityLogInterceptor)` + `@LogActivity({ action, entityType, recordId, details })`.
   - Always unwrap response safely inside `@LogActivity` callbacks: `const data = res?.data ?? res;`.
   - Complete Swagger docs: `@ApiOperation`, `@ApiCreatedResponse` / `@ApiOkResponse`, and relevant error `@ApiResponse` statuses (400, 401, 403, 404, 409, 429) — no duplicate status decorators.
   - Zero `console.log` statements anywhere.

2. Service & Prisma Pattern:
   - Strict multi-tenancy: Always scope queries by `hotelId` from `@CurrentUser()`. Never accept `hotelId` from request body for non-SUPER_ADMIN users.
   - Clean input normalization: `.trim()` required strings and phone numbers; convert optional empty strings to `null` (`dto.field?.trim() || null`).
   - Explicit Prisma `select` on all `User` queries so `password` is NEVER returned.
   - Hash passwords (`bcrypt.hash(password, 12)`) OUTSIDE `prisma.$transaction`. - Use `prisma.$transaction` for multi-table writes.
   - Respect soft-delete (`deletedAt: null`) on `Hotel`, `User`, and `MenuItem`.
   - Throw appropriate HTTP exceptions (`ConflictException`, `NotFoundException`, `ForbiddenException`, `BadRequestException`, `InternalServerErrorException`).

3. Module & DTO Structure:
   - Every module lives in `src/modules/<module-name>/` with `<module>.module.ts`, `<module>.controller.ts`, `<module>.service.ts`, and a `dto/` folder.
   - All DTOs use `class-validator`, `class-transformer`, and Swagger `@ApiProperty` / `@ApiPropertyOptional` with realistic examples.
   - All `GET` list endpoints use `PaginationDto` (`page`, `limit`, `search`) and return `{ items, meta: { total, page, limit, totalPages } }`.

================================================================
PART 1: REFACTOR / REPLACE EXISTING ENDPOINTS
================================================================
- Inspect all existing endpoints in `src/modules/` (except `register-hotel`, which is already finalized).
- Refactor/replace `login`, `getMe`, and any other existing controllers/services/DTOs so they 100% match the reference pattern above.

================================================================
PART 2: BUILD ALL REMAINING MODULES IN THE SAME STRUCTURE
================================================================
Implement and register each module in `AppModule`:

1. `hotels`:
   - `GET /hotels/me` (OWNER, MANAGER): Current hotel profile + subscription summary.
   - `PATCH /hotels/me` (OWNER): Update name, slogan, logoUrl, address, phone, currency, vatPercentage.
   - `GET /hotels` & `PATCH /hotels/:id/status` (SUPER_ADMIN): Paginated list of hotels + activate/deactivate.

2. `subscriptions`:
   - `GET /subscriptions/plans` (@Public()): List active subscription plans.
   - `POST /subscriptions/plans` & `PATCH /subscriptions/plans/:id` (SUPER_ADMIN): Create/update plans.
   - `GET /subscriptions/current` (OWNER, MANAGER): Active subscription, remaining days, and usage vs limits (`tablesUsed/maxTables`, `staffUsed/maxStaff`).
   - `POST /subscriptions/renew` (SUPER_ADMIN, OWNER): Record `SaasPayment` and extend/upgrade `Subscription` in `$transaction`.  3. `tables`: - `POST /tables` (OWNER, MANAGER): Enforce `plan.maxTables` limit; auto-generate unique `qrToken`. - `GET /tables` (OWNER, MANAGER, WAITER): List tables with active order count & occupancy status. - `PATCH /tables/:id`, `PATCH /tables/:id/regenerate-qr`, `DELETE /tables/:id` (OWNER, MANAGER).  4. `menu`: - Categories CRUD: `POST /menu/categories`, `GET /menu/categories`, `PATCH /menu/categories/:id`, `DELETE /menu/categories/:id` (OWNER, MANAGER). - Menu Items CRUD: `POST /menu/items`, `GET /menu/items` (filter by `categoryId`, `isAvailable`, `search`), `PATCH /menu/items/:id`, `DELETE /menu/items/:id` (soft delete) (OWNER, MANAGER). - `PATCH /menu/items/:id/availability` (OWNER, MANAGER, CHEF): Toggle `isAvailable` stock status.  5. `public-menu` (Customer QR Flow — all `@Public()`): - `GET /public/menu/:qrToken`: Validate active table, active hotel, and valid subscription; return hotel info, table name, and active categories with available items. - `POST /public/orders/:qrToken` (with `@Throttle`): Validate items belong to the hotel and `isAvailable === true`, calculate `subTotal`, `vatAmount`, `grandTotal` server-side, generate daily sequential `invoiceNumber`, create `Order` + `OrderItem[]` in `$transaction`, mark table `isOccupied = true`.
   - `GET /public/orders/:orderId`: Live order status tracking for customer.
   - `POST /public/service-requests/:qrToken` (with `@Throttle`): Create `ServiceRequest` (`CALL_WAITER`, `REQUEST_BILL`, `NEED_WATER`, `CLEAN_TABLE`).

6. `orders` (Admin POS & Kitchen):
   - `GET /orders` (OWNER, MANAGER, CHEF, WAITER): Paginated list with filters (`status`, `paymentStatus`, `tableId`, date range).
   - `GET /orders/:id`: Full order details with items & table.
   - `PATCH /orders/:id/status` (OWNER, MANAGER, CHEF, WAITER): Validated status transitions (`PENDING -> CONFIRMED -> PREPARING -> SERVED -> COMPLETED / CANCELLED`).
   - `PATCH /orders/:id/payment` (OWNER, MANAGER): Apply optional discount, recalculate `grandTotal`, set `paymentStatus = PAID`, `paymentMethod`, and free table (`isOccupied = false`) if no other unpaid orders remain on that table.
   - `GET /orders/service-requests` & `PATCH /orders/service-requests/:id/resolve` (OWNER, MANAGER, WAITER).

7. `accounting`:
   - Expenses CRUD: `POST /accounting/expenses`, `GET /accounting/expenses` (filter by category & date range), `PATCH /accounting/expenses/:id`, `DELETE /accounting/expenses/:id` (OWNER, MANAGER).
   - `GET /accounting/summary` (OWNER): Date-range report returning `totalSales` (from PAID orders), `totalExpenses`, `totalSalariesPaid`, and `netProfit`.

8. `hr`:
   - Staff CRUD: `POST /hr/staff` (enforce `plan.maxStaff` limit, hash password outside transaction, role restricted to MANAGER/CHEF/WAITER), `GET /hr/staff`, `PATCH /hr/staff/:id`, `DELETE /hr/staff/:id` (soft delete) (OWNER).
   - Attendance: `POST /hr/attendance`, `GET /hr/attendance` (filter by `userId`, date range) (OWNER, MANAGER).
   - Salary Payments: `POST /hr/salaries`, `GET /hr/salaries` (filter by `salaryMonth`, `userId`) (OWNER).

9. `activity