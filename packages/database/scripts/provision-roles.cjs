const fs = require("node:fs");
const path = require("node:path");

// The administrative target must be supplied explicitly. There is deliberately no fallback
// to DIRECT_URL or DATABASE_URL, which may come from an unrelated .env file.
const adminUrl = process.env.ADMIN_DATABASE_URL?.trim();
if (!adminUrl) {
  console.error(
    "❌ ADMIN_DATABASE_URL must be set explicitly to the administrative connection URL of the target database. No fallback is used.",
  );
  process.exit(1);
}

const { createDatabaseClient } = require("../dist/index.js");
const prisma = createDatabaseClient(adminUrl);

// Removes the comment and blank lines that precede a statement. A chunk that begins
// with a comment must not be discarded, because the statement follows the comment.
function withoutLeadingComments(chunk) {
  const lines = chunk.split(/\r?\n/);
  while (lines.length > 0 && (lines[0].trim() === "" || lines[0].trim().startsWith("--"))) {
    lines.shift();
  }
  return lines.join("\n").trim();
}

function splitStatements(sql) {
  const statements = [];
  let current = "";
  let inDollarQuote = false;

  for (let i = 0; i < sql.length; i++) {
    const char = sql[i];
    const nextChar = sql[i + 1];

    if (char === "$" && nextChar === "$") {
      inDollarQuote = !inDollarQuote;
      current += "$$";
      i++;
      continue;
    }

    if (char === ";" && !inDollarQuote) {
      const statement = withoutLeadingComments(current);
      if (statement) {
        statements.push(statement);
      }
      current = "";
      continue;
    }

    current += char;
  }

  const finalStatement = withoutLeadingComments(current);
  if (finalStatement) {
    statements.push(finalStatement);
  }

  return statements;
}

async function provisionRoles() {
  console.log(
    "🔐 Provisioning least-privilege PostgreSQL roles (elimara_migrator and elimara_app)...",
  );
  const sqlPath = path.resolve(__dirname, "neon-roles-provisioning.sql");
  const rawSql = fs.readFileSync(sqlPath, "utf8");
  const statements = splitStatements(rawSql);

  try {
    for (const stmt of statements) {
      if (!stmt || stmt.startsWith("--")) continue;
      await prisma.$executeRawUnsafe(stmt);
    }
    console.log(
      "✅ Roles 'elimara_migrator' and 'elimara_app' successfully provisioned with least-privilege boundaries.",
    );
  } finally {
    await prisma.$disconnect();
  }
}

provisionRoles().catch((err) => {
  console.error("❌ Role provisioning failed:", err.message || err);
  process.exit(1);
});
