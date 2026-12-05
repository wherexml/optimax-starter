import path from "node:path";
import { fileURLToPath } from "node:url";
import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { Pool } from "pg";

const databaseUrl = process.env.DATABASE_URL?.trim();
if (!databaseUrl) {
  console.error("DATABASE_URL is required for db:migrate:deploy");
  process.exit(1);
}

const migrationsFolder = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "./migrations",
);

const pool = new Pool({ connectionString: databaseUrl });

try {
  await migrate(drizzle({ client: pool }), { migrationsFolder });
  console.log(`Migrations up to date (${migrationsFolder})`);
} finally {
  await pool.end();
}
