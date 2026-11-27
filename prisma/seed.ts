import 'dotenv/config';
import { PrismaPg } from '@prisma/adapter-pg';
import * as bcrypt from 'bcrypt';
import { PrismaClient, Role } from '@prisma/client';

const connectionString = process.env.DATABASE_URL;
if (!connectionString) {
  throw new Error('DATABASE_URL is not configured');
}

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString }),
});

async function main() {
  const password = await bcrypt.hash('admin123', 10);

  await prisma.user.upsert({
    where: { phone: '01700000000' },
    update: {
      name: 'EasyMenu Super Admin',
      email: 'admin@easymenu.app',
      password,
      role: Role.SUPER_ADMIN,
      hotelId: null,
    },
    create: {
      name: 'EasyMenu Super Admin',
      phone: '01700000000',
      email: 'admin@easymenu.app',
      password,
      role: Role.SUPER_ADMIN,
    },
  });

  const plans = [
    {
      name: 'Free Trial',
      monthlyPrice: 0,
      yearlyPrice: 0,
      maxTables: 5,
      maxStaff: 3,
      hasAnalytics: false,
    },
    {
      name: 'Basic',
      monthlyPrice: 999,
      yearlyPrice: 9990,
      maxTables: 15,
      maxStaff: 10,
      hasAnalytics: false,
    },
    {
      name: 'Pro',
      monthlyPrice: 1999,
      yearlyPrice: 19990,
      maxTables: 100,
      maxStaff: 50,
      hasAnalytics: true,
    },
  ];

  for (const plan of plans) {
    await prisma.subscriptionPlan.upsert({
      where: { name: plan.name },
      update: plan,
      create: plan,
    });
  }
}

main()
  .catch((error: unknown) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });