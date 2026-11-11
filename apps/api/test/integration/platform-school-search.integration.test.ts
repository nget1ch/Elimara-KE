import { randomUUID } from "node:crypto";
import { PrismaPlatformAdminStore } from "@elimara/database";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import {
  createTestSchool,
  ensureDatabaseConnected,
  getTestPrismaClient,
  type TestSchoolFixture,
} from "./setup.js";

describe("PostgreSQL Integration: Platform school search", () => {
  const prisma = getTestPrismaClient();
  const store = new PrismaPlatformAdminStore(prisma);
  const createdSchoolIds: string[] = [];
  let nameMatch: TestSchoolFixture;
  let emailMatch: TestSchoolFixture;
  let phoneMatch: TestSchoolFixture;
  let searchToken: string;

  beforeAll(async () => {
    await ensureDatabaseConnected(prisma);
    searchToken = randomUUID().replaceAll("-", "").slice(0, 8);
    nameMatch = await createTestSchool(prisma, `Name-${searchToken}`);
    createdSchoolIds.push(nameMatch.id);
    emailMatch = await createTestSchool(prisma, `Email owner-${searchToken}`);
    createdSchoolIds.push(emailMatch.id);
    phoneMatch = await createTestSchool(prisma, `Phone owner-${searchToken}`);
    createdSchoolIds.push(phoneMatch.id);

    await Promise.all([
      prisma.school.update({
        where: { id: emailMatch.id },
        data: { contactEmail: `Contact-${searchToken}@example.test` },
      }),
      prisma.school.update({
        where: { id: phoneMatch.id },
        data: { contactPhone: `+1-555-${searchToken}` },
      }),
    ]);
  });

  // These fixtures are bare school rows with no dependent records, so they are removed
  // directly. The shared cleanupTestSchools helper references removed Prisma models and
  // swallows errors; any failure here must fail the run instead.
  afterAll(async () => {
    try {
      if (createdSchoolIds.length > 0) {
        await prisma.school.deleteMany({ where: { id: { in: createdSchoolIds } } });
      }
    } finally {
      await prisma.$disconnect();
    }
  });

  it("matches name, contact email, and contact phone case-insensitively", async () => {
    const [byName, byEmail, byPhone] = await Promise.all([
      store.listSchools({ limit: 10, offset: 0, search: `NAME-${searchToken.toUpperCase()}` }),
      store.listSchools({ limit: 10, offset: 0, search: `CONTACT-${searchToken.toUpperCase()}` }),
      store.listSchools({ limit: 10, offset: 0, search: `555-${searchToken}` }),
    ]);

    expect(byName.items.map((school) => school.id)).toEqual([nameMatch.id]);
    expect(byEmail.items.map((school) => school.id)).toEqual([emailMatch.id]);
    expect(byPhone.items.map((school) => school.id)).toEqual([phoneMatch.id]);
  });
});
