import { neon } from "@neondatabase/serverless";

// A placeholder URL keeps imports working when DATABASE_URL is missing; queries then fail and pages show a setup hint.
export const sql = neon(process.env.DATABASE_URL || "postgresql://unconfigured:unconfigured@localhost/unconfigured");
