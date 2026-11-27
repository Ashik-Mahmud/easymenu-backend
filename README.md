# 🍽️ EasyMenu — Smart QR Ordering & Hotel Management SaaS

> **"স্ক্যান করুন, অর্ডার দিন, হিসাব রাখুন সহজে!"**  
> *Smart QR Ordering, POS, Accounting & HR Management System for Local Hotels & Restaurants.*

---

## 📖 Project Overview

**EasyMenu** is a multi-tenant Software-as-a-Service (SaaS) platform designed specifically for local hotels, restaurants, coffee shops, and cabin-based dining spaces in Bangladesh. 

Customers simply scan a table/cabin-specific **QR Code** to browse the live digital menu and place orders directly from their smartphones—no app installation required. Meanwhile, hotel owners and managers get a real-time dashboard to manage orders, toggle item availability, track daily sales & expenses, manage staff salaries/attendance, and monitor net profit.

---

## 🛠️ Tech Stack

### Backend (Current Repository)
- **Framework:** NestJS (Node.js & TypeScript)
- **Database:** PostgreSQL
- **ORM:** Prisma Client `7.10.1` with the `@prisma/prisma7` CLI alias; Prisma Platform CLI `8.0.0-rc.36` remains configured for platform skills
- **Authentication & Security:** JWT (`@nestjs/jwt`, Passport), Role-Based Access Control (RBAC), `bcrypt`
- **Real-time Communication:** Socket.IO (Planned for Phase 4)

### Frontend (Upcoming)
- **Framework:** Next.js (App Router)
- **Styling:** Tailwind CSS

---

## 🏗️ Multi-Tenant SaaS Architecture & Database Modules

Every restaurant/hotel operates as an isolated tenant (`hotelId`), ensuring complete data privacy and scalability. The database schema (`prisma/schema.prisma`) is structured into **6 core modules**:

1. **SaaS Subscription & Billing Engine:**
   - `SubscriptionPlan`, `Subscription`, `SaasPayment`
   - Supports Free Trial, Monthly/Yearly billing cycles, table/staff limits, and automated expiration checks.
2. **Tenant & Role-Based Access Control (RBAC):**
   - `Hotel`, `User`
   - Roles: `SUPER_ADMIN` (Platform Owner), `OWNER` (Hotel Owner), `MANAGER`, `CHEF`, `WAITER`.
3. **Tables/Cabins, QR & Live Service Calls:**
   - `Table`, `ServiceRequest`
   - Unique `qrToken` per table/cabin + one-tap customer requests (`CALL_WAITER`, `REQUEST_BILL`, `NEED_WATER`, `CLEAN_TABLE`).
4. **Menu & Order Management (POS):**
   - `Category`, `MenuItem`, `Order`, `OrderItem`
   - Real-time stock toggling (`isAvailable`), VAT/Discount calculations, and order lifecycle tracking (`PENDING` → `CONFIRMED` → `PREPARING` → `SERVED` → `COMPLETED`).
5. **Accounting & HR Management:**
   - `Expense`, `Attendance`, `SalaryPayment`
   - Daily expense tracking, employee attendance logs, monthly payroll, and automated **Net Profit** calculation.
6. **Audit / Activity Logs:**
   - `ActivityLog`
   - Tracks critical actions (e.g., order cancellations, menu price updates, expense entries) with user details and timestamps for fraud prevention.

---

## 🚀 Local Setup & Installation Guide

### 1. Prerequisites
- **Node.js** (v20 or higher)
- **PostgreSQL** (v14 or higher running locally or via Docker)

### 2. Install Dependencies
```bash
npm install
```

### 3. Configure Environment Variables
Copy `.env.example` to `.env` and update your PostgreSQL credentials:
```bash
cp .env.example .env
```

Example `.env`:
```env
DATABASE_URL="postgresql://postgres:your_password@localhost:5432/easymenu?schema=public"
JWT_SECRET="easymenu-super-secret-jwt-key-change-in-prod"
JWT_EXPIRES_IN="7d"
PORT=5000
```

### 4. Generate Prisma Client & Run Migrations
```bash
# Generate Prisma Client (ORM CLI alias; use the Prisma 7 config)
npx prisma7 generate --config prisma7.config.ts

# Create database tables
npx prisma7 migrate dev --config prisma7.config.ts --name init_saas_schema
```

### 5. Seed Initial Data (Super Admin & Subscription Plans)
```bash
npx prisma7 db seed --config prisma7.config.ts
```

### 6. Start the Development Server
```bash
npm run start:dev
```
The API server will run at `http://localhost:5000`.
API routes use the `/api/v1` prefix; Swagger UI is available at
`http://localhost:5000/api/docs`. Hotel registration and login are available at
`POST /api/v1/auth/register-hotel` and `POST /api/v1/auth/login`; the current
profile is at `GET /api/v1/auth/me`.

### Current API modules

The backend includes tenant-scoped hotel profiles, subscription plans and
renewals, table/QR management, menu categories and items, public QR ordering
and service requests, order and payment management, expenses and financial
summaries, and staff, attendance, and salary management. Tenant resources are
scoped to the authenticated user's hotel; public QR routes validate the table,
hotel, and subscription before accepting requests.

---

## 🔑 Default Seeded Credentials & Plans

After running `npx prisma7 db seed --config prisma7.config.ts`, the following records are automatically created:

### Super Admin Account
- **Phone:** `01700000000`
- **Email:** `admin@easymenu.app`
- **Password:** `admin123`
- **Role:** `SUPER_ADMIN`

### Subscription Plans
| Plan Name | Monthly Price | Yearly Price | Max Tables | Max Staff | Advanced Analytics |
| :--- | :---: | :---: | :---: | :---: | :---: |
| **Free Trial** | ৳0 | ৳0 | 5 | 3 | ❌ |
| **Basic** | ৳999 | ৳9,990 | 15 | 10 | ❌ |
| **Pro** | ৳1,999 | ৳19,990 | 100 | 50 | ✅ |

---

## 🗺️ Development Roadmap

- [x] **Phase 1:** Project Initialization, Prisma v8 Config, Complete SaaS Schema, Seed Script & Documentation
- [x] **Phase 2:** Hotel Onboarding (Auto 14-Day Free Trial), JWT Authentication, RBAC & Subscription Guards
- [x] **Phase 3:** Core APIs (Tables & QR Tokens, Categories, Menu Items with Stock Toggle, Public Menu, and QR Orders)
- [ ] **Phase 4:** Real-time Order & Service Request Engine using WebSockets (Socket.IO)
- [x] **Phase 5:** Accounting (Expenses, Daily/Monthly Profit Reports) & HR (Attendance & Payroll) APIs
- [ ] **Phase 6:** Next.js + Tailwind CSS Frontend (Customer QR Menu UI + Owner/Staff Dashboard + Super Admin Panel)

---

## 📄 License
Proprietary — Built for **EasyMenu SaaS**.