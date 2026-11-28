// Applies a SQL file to the Neon database in DATABASE_URL.
// Usage: npm run db:setup                      (runs db/schema.sql, safe to repeat)
//        npm run db:setup -- db/other-file.sql (runs another file)
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import pg from "pg";
 
const url = process.env.DATABASE_URL;
if (!url) {
  console.error("Set DATABASE_URL in .env.local");
  process.exit(1);
}
 
const file = resolve(process.argv[2] ?? "scripts/db/schema.sql");
const sqlText = readFileSync(file, "utf8");
 
const client = new pg.Client({ connectionString: url });
try {
  await client.connect();
  await client.query(sqlText); // the whole file runs as one script
  console.log(`Applied ${file}`);
} catch (err) {
  console.error("Failed:", err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await client.end();
}
 
