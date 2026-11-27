We are adding a 2-layer Anti-Prank & Spam Protection system to our "EasyMenu" NestJS + Prisma + PostgreSQL backend.
DO NOT modify our finalized `register-hotel` endpoint or `ActivityLogInterceptor`.
Follow our exact GOLDEN REFERENCE PATTERN (strict multi-tenancy via `@CurrentUser()`, `@UseInterceptors(ActivityLogInterceptor)` + `@LogActivity(...)` with `const data = res?.data ?? res;`, complete Swagger decorators, zero `console.log`).

Please implement the following updates carefully, handling EVERY edge case listed below:

================================================================
1. PRISMA SCHEMA UPDATES (`prisma/schema.prisma`)
================================================================
- On `Hotel` model:
  - Add `requireTableUnlock Boolean @default(false)` (opt-in toggle for hotels that want staff to unlock tables before QR ordering).
- On `Table` model:
  - Add `isOpenForOrdering Boolean @default(false)` (tracks whether staff has unlocked this table for the current guest session).

================================================================
2. HOTEL SETTINGS UPDATE (`src/modules/hotels/`)
================================================================
- Update `UpdateHotelDto` (used in `PATCH /hotels/me`, Role: OWNER) to allow updating `requireTableUnlock?: boolean`.
- Ensure `GET /hotels/me` returns `requireTableUnlock`.

================================================================
3. TABLE UNLOCK / LOCK & QR REGENERATION (`src/modules/tables/`)
================================================================
- Verify `PATCH /tables/:id/regenerate-qr` (Roles: OWNER, MANAGER) exists, validates `hotelId`, generates a new unique `qrToken` (UUID), and logs activity.
- Add `PATCH /tables/:id/ordering-status` (Roles: OWNER, MANAGER, WAITER):
  - Accepts DTO `{ isOpenForOrdering: boolean }`.
  - Validates table belongs to `hotelId` and `table.isActive === true`.
  - Edge Cases:
    - If `isOpenForOrdering === true`: set `isOpenForOrdering = true`.
    - If `isOpenForOrdering === false`: set `isOpenForOrdering = false`. Also check if there are any `UNPAID` non-cancelled orders on that table; if NONE exist, set `isOccupied = false` as well (handles cases where guests sat down and left without ordering).
  - Emit a real-time Socket.IO event `table:updated` to room `hotel:${hotelId}` via `RealtimeGateway` so all staff dashboards update immediately.
  - Attach `@UseInterceptors(ActivityLogInterceptor)` + `@LogActivity(...)`.
- Ensure `GET /tables` returns `isOpenForOrdering` alongside `isOccupied`.

================================================================
4. LAYER 1: DEFAULT SILENT ANTI-SPAM PROTECTION (`src/modules/public-menu/`)
================================================================
Apply these protections to ALL hotels by default (regardless of `requireTableUnlock`):

A) Service Request Spam & Cooldown (`POST /public/service-requests/:qrToken`):
- Edge Case 1 (Duplicate Active Request): Before creating a new `ServiceRequest`, check if an unresolved (`isResolved: false`) request of the SAME `type` already exists for this `tableId`. If it does, throw `ConflictException('A similar request is already active for this table. Staff has been notified.')` (do NOT create a duplicate DB row or spam Socket.IO).
- Edge Case 2 (Post-Resolution Cooldown): Check the most recent resolved (`isResolved: true`) request of the SAME `type` for this `tableId`. If it was created within the last 2 minutes, throw `HttpException('Please wait a moment before sending this request again.', HttpStatus.TOO_MANY_REQUESTS)`.

B) Public Order Limits (`POST /public/orders/:qrToken`):
- Edge Case 1 (Max Pending Orders per Table): Count existing orders on this `tableId` with `status === OrderStatus.PENDING`. If count >= 2, throw `BadRequestException('You already have pending orders being reviewed. Please wait for staff confirmation.')`.
- Edge Case 2 (Absurd Quantity Prank Guard):
  - In DTO validation (`class-validator`), enforce `@Min(1)` and `@Max(20)` on each item's `quantity`.
  - In service logic, enforce that the sum of all item quantities in a single public order does not exceed 50; otherwise throw `BadRequestException('Order quantity exceeds the limit for self-ordering. Please contact a waiter for large group orders.')`.

================================================================
5. LAYER 2: OPTIONAL TABLE UNLOCK ENFORCEMENT (`public-menu` & `orders`)
================================================================
A) `GET /public/menu/:qrToken`:
- Always allow customers to browse the menu even when `hotel.requireTableUnlock === true` and `table.isOpenForOrdering === false`.
- Compute `canOrder = !hotel.requireTableUnlock || table.isOpenForOrdering`.
- Return `canOrder` and `requireTableUnlock: hotel.requireTableUnlock` in the response so the frontend knows whether to enable ordering/service buttons or show a "Please ask a waiter to open your table" banner.

B) `POST /public/orders/:qrToken` AND `POST /public/service-requests/:qrToken`:
- If `hotel.requireTableUnlock === true` AND `table.isOpenForOrdering === false`:
  - Throw `ForbiddenException('This table is not open for ordering yet. Please ask a staff member to unlock your table.')`.

C) Auto-Unlock on Manual POS (`POST /orders`):
- When staff creates a `DINE_IN` order via `POST /orders`, set BOTH `isOccupied = true` AND `isOpenForOrdering = true` on that table (since staff already verified the guest is seated).

D) Auto-Lock on Bill Payment (`PATCH /orders/:id/payment`):
- When an order is marked `PAID` and `order.tableId` is not null:
  - Check if any other `UNPAID` non-cancelled orders remain on that same `tableId`.
  - If NONE remain, update the table to `isOccupied = false` AND `isOpenForOrdering = false` (automatically locking the table after the guest pays and leaves so remote QR pranksters cannot order later).

================================================================
6. VERIFICATION
================================================================
- Run `npx prisma format`, `npx prisma generate`, and `npm run build`.
- Fix any TypeScript or Prisma errors until the build passes with 0 errors.
- Remind me to run `npx prisma migrate dev --name add_anti_prank_and_table_unlock`.