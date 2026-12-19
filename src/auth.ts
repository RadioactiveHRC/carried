import NextAuth from "next-auth";
import Google from "next-auth/providers/google";

// Read-only access to Drive is all we need to read a doc's revision history.
const DRIVE_READONLY = "https://www.googleapis.com/auth/drive.readonly";

export const { handlers, auth, signIn, signOut } = NextAuth({
  // Without this, `next start` on localhost throws "UntrustedHost".
  trustHost: true,
  providers: [
    Google({
      authorization: {
        params: { scope: `openid email profile ${DRIVE_READONLY}` },
      },
    }),
  ],
  session: { strategy: "jwt" },
  callbacks: {
    // Runs when the login cookie is created or read.
    // We save Google's access token inside the encrypted cookie (the JWT).
    // We do NOT copy it into the session, so it never reaches the browser.
    jwt({ token, account }) {
      if (account) {
        token.accessToken = account.access_token;
        token.expiresAt = account.expires_at; // seconds since 1970
      }
      return token;
    },
  },
});
