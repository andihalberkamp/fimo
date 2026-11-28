// Runs a data loader for a page and returns a fallback instead of crashing when the database
// is not configured or not migrated yet. The page shows `error` as a setup hint.
export async function safeLoad<T>(load: () => Promise<T>, fallback: T): Promise<{ data: T; error: string | null }> {
  if (!process.env.DATABASE_URL) return { data: fallback, error: "DATABASE_URL is not configured." };
  try {
    return { data: await load(), error: null };
  } catch (e) {
    const code = (e as { code?: string }).code;
    console.error("Page data could not be loaded", { error_type: (e as Error).name, code: code ?? "" });
    return {
      data: fallback,
      error: code === "42P01" || code === "42703" ? "The database schema is outdated. Run npm run db:setup." : "Data could not be loaded.",
    };
  }
}
