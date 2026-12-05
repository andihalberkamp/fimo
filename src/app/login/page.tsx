import Logo from "@/components/Logo";
import { LoginForm } from "@/components/LoginForm";
import { googleEnabled } from "@/lib/auth";

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string; next?: string }> }) {
  const { error, next } = await searchParams;
  // Only same-site paths, so the login cannot be turned into an open redirect.
  const callbackUrl = next && /^\/(?![/\\])/.test(next) ? next : "/";
  return (
    <main className="login-page">
      <div className="login-intro">
        <Logo className="login-logo" tone="inverse" size={52} />
        <p className="login-eyebrow">Financial monitoring, simplified</p>
        <h1>Your finances.<br /><span>In focus.</span></h1>
        <p>Keep track of invoices and connected accounts, all in one place.</p>
        <div className="login-features"><span>Invoices</span><span>Accounts</span><span>Overview</span></div>
      </div>
      <LoginForm
        googleEnabled={googleEnabled}
        callbackUrl={callbackUrl}
        passwordEnabled={Boolean(process.env.APP_PASSWORD && process.env.SESSION_SECRET)}
        error={error === "AccessDenied" ? "This Google account is not allowed to sign in." :
          error ? "Sign-in failed. Please try again." : undefined}
      />
    </main>
  );
}
