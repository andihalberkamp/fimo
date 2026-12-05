"use client";

import { useState, type FormEvent } from "react";
import { signIn } from "next-auth/react";

export function LoginForm({ googleEnabled, passwordEnabled, error: initialError, callbackUrl = "/" }: {
  googleEnabled: boolean;
  callbackUrl?: string;
  passwordEnabled: boolean;
  error?: string;
}) {
  const [error, setError] = useState(initialError);
  const [pending, setPending] = useState<"google" | "credentials" | null>(null);
  const [showPassword, setShowPassword] = useState(false);

  async function login(provider: "google" | "credentials", password?: string) {
    if (pending) return;
    setPending(provider);
    setError(undefined);
    try {
      if (provider === "google") {
        await signIn("google", { callbackUrl });
      } else {
        const result = await signIn("credentials", { password, redirect: false, callbackUrl });
        if (result?.ok && !result.error) {
          window.location.assign(callbackUrl);
          return;
        }
        setError(result?.error === "CredentialsSignin" ? "That password didn’t match. Please try again." : "Sign-in failed. Please try again.");
        setPending(null);
      }
    } catch {
      setError("Sign-in failed. Please try again.");
      setPending(null);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void login("credentials", String(new FormData(event.currentTarget).get("password")));
  }

  return (
    <section className="login-card" aria-labelledby="sign-in-title">
      <h2 id="sign-in-title">Welcome back</h2>
      <p className="login-description">Sign in to your financial workspace.</p>
      {googleEnabled && (
        <button type="button" className="btn login-google" disabled={Boolean(pending)} onClick={() => void login("google")}>
          <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
            <path fill="#4285F4" d="M21.6 12.23c0-.71-.06-1.39-.18-2.05H12v3.88h5.38a4.6 4.6 0 0 1-2 3.02v2.51h3.24c1.9-1.75 2.98-4.33 2.98-7.36Z" />
            <path fill="#34A853" d="M12 22c2.7 0 4.96-.9 6.62-2.41l-3.24-2.51c-.9.6-2.04.96-3.38.96-2.6 0-4.8-1.76-5.59-4.12H3.07v2.59A10 10 0 0 0 12 22Z" />
            <path fill="#FBBC05" d="M6.41 13.92a6 6 0 0 1 0-3.84V7.49H3.07a10 10 0 0 0 0 9.02l3.34-2.59Z" />
            <path fill="#EA4335" d="M12 5.96c1.47 0 2.79.51 3.82 1.51l2.87-2.87A9.62 9.62 0 0 0 12 2a10 10 0 0 0-8.93 5.49l3.34 2.59A5.99 5.99 0 0 1 12 5.96Z" />
          </svg>
          {pending === "google" ? "Connecting to Google…" : "Continue with Google"}
        </button>
      )}
      {passwordEnabled && (
        <form onSubmit={submit} className="login-form">
          {googleEnabled && <div className="login-divider">or use your password</div>}
          <label htmlFor="password">Password</label>
          <div className="login-password">
            <input id="password" name="password" type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder="Enter your password" required disabled={Boolean(pending)} aria-describedby={error ? "login-error" : undefined} />
            <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} aria-controls="password" disabled={Boolean(pending)} onClick={() => setShowPassword(!showPassword)}>{showPassword ? "Hide" : "Show"}</button>
          </div>
          <button type="submit" className="btn login-submit" disabled={Boolean(pending)}>{pending === "credentials" ? "Signing in…" : "Sign in"}</button>
        </form>
      )}
      <div aria-live="polite" aria-atomic="true">
        {pending && <span className="login-sr-only">{pending === "google" ? "Connecting to Google…" : "Signing in…"}</span>}
      </div>
      {error && <p id="login-error" className="login-error" role="alert">{error}</p>}
      {!googleEnabled && !passwordEnabled && <p className="login-error" role="status">Sign-in is not configured. Contact the app owner.</p>}
      {(googleEnabled || passwordEnabled) && <p className="login-note">Private workspace · Authorized access only</p>}
    </section>
  );
}
