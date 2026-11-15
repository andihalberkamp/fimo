import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { sessionToken } from "@/lib/auth";

async function login(form: FormData) {
  "use server";
  if (form.get("password") !== process.env.APP_PASSWORD) redirect("/login?error=1");
  (await cookies()).set("fimo_session", await sessionToken(), {
    httpOnly: true, secure: true, sameSite: "lax", maxAge: 60 * 60 * 24 * 7, path: "/",
  });
  redirect("/");
}

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main>
      <form action={login} className="card" style={{ maxWidth: 380, margin: "48px auto", display: "grid", gap: 12 }}>
        <h1>Sign in</h1>
        <input name="password" type="password" placeholder="Password" required style={{ padding: 14, borderRadius: 12, border: "1px solid var(--line)" }} />
        {error && <small>Wrong password.</small>}
        <button className="btn">Continue</button>
      </form>
    </main>
  );
}
