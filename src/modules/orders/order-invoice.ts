import { Prisma } from '@prisma/client';

export async function nextInvoiceNumber(
  transaction: Prisma.TransactionClient,
  hotelId: string,
  now: Date,
): Promise<string> {
  const todayStart = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()),
  );
  const tomorrowStart = new Date(todayStart);
  tomorrowStart.setUTCDate(tomorrowStart.getUTCDate() + 1);
  const datePart = todayStart.toISOString().slice(0, 10).replace(/-/g, '');

  await transaction.$executeRaw`
    SELECT pg_advisory_xact_lock(hashtext(${hotelId}), hashtext(${datePart}))
  `;
  const dailyOrderCount = await transaction.order.count({
    where: {
      hotelId,
      createdAt: { gte: todayStart, lt: tomorrowStart },
    },
  });
  return `${datePart}-${String(dailyOrderCount + 1).padStart(4, '0')}`;
}
