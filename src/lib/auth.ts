import type { NextAuthOptions } from "next-auth";
import CredentialsProvider from "next-auth/providers/credentials";
import GoogleProvider from "next-auth/providers/google";

export const googleEnabled = Boolean(
  process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET &&
  process.env.GOOGLE_ALLOWED_EMAIL?.trim() && process.env.SESSION_SECRET,
);

export const authOptions: NextAuthOptions = {
  secret: process.env.SESSION_SECRET,
  session: { strategy: "jwt", maxAge: 60 * 60 * 24 * 7 },
  jwt: { maxAge: 60 * 60 * 24 * 7 },
  pages: { signIn: "/login", error: "/login" },
  providers: [
    CredentialsProvider({
      name: "Password",
      credentials: { password: { label: "Password", type: "password" } },
      async authorize(credentials) {
        if (!process.env.SESSION_SECRET || !process.env.APP_PASSWORD ||
            credentials?.password !== process.env.APP_PASSWORD) return null;
        return { id: "owner", name: "Owner" };
      },
    }),
    ...(googleEnabled ? [GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
    })] : []),
  ],
  callbacks: {
    async signIn({ account, profile }) {
      if (account?.provider === "credentials") return true;
      if (account?.provider !== "google" || !profile || !("email_verified" in profile)) return false;
      return profile.email_verified === true &&
        Boolean(process.env.GOOGLE_ALLOWED_EMAIL?.trim()) &&
        profile.email?.toLowerCase() === process.env.GOOGLE_ALLOWED_EMAIL?.trim().toLowerCase();
    },
  },
};
