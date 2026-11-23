import { createDatabaseClient } from "@elimara/database";
const prisma = createDatabaseClient(process.env.DATABASE_URL);

async function main() {
  const u = await prisma.user.findUnique({
    where: { email: "dean@elimara.dev" },
    include: {
      memberships: {
        include: {
          roleGrants: {
            include: {
              role: {
                include: { permissions: true },
              },
            },
          },
        },
      },
    },
  });

  console.log("User email:", u?.email);
  if (u?.memberships) {
    for (const m of u.memberships) {
      console.log("School ID:", m.schoolId);
      for (const r of m.roleGrants) {
        console.log("Role key:", r.role.key, "Role name:", r.role.name);
        console.log("Permissions:", r.role.permissions.map((p) => p.permissionKey));
      }
    }
  }
}

main().finally(() => prisma.$disconnect());
