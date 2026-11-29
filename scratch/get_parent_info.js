import { PrismaClient } from '@elimara/database';
import { execSync } from 'child_process';

async function main() {
  const prisma = new PrismaClient();
  const email = 'parent@elimara.dev';
  const user = await prisma.user.findUnique({ where: { email }, select: { id: true } });
  if (!user) {
    console.log('User not found');
    return;
  }
  const session = await prisma.userSession.findFirst({
    where: { userId: user.id, expiresAt: { gt: new Date() } },
    select: { id: true },
  });
  const schoolMembership = await prisma.schoolMembership.findFirst({
    where: { userId: user.id, status: 'ACTIVE' },
    select: { schoolId: true },
  });
  console.log('USER_ID', user.id);
  console.log('SESSION_ID', session?.id ?? 'none');
  console.log('SCHOOL_ID', schoolMembership?.schoolId ?? 'none');
}

main().finally(() => process.exit());
