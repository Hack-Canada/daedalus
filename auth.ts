import { cache } from "react";
import { DrizzleAdapter } from "@auth/drizzle-adapter";
import { and, eq, isNull } from "drizzle-orm";
import NextAuth, { DefaultSession } from "next-auth";

import authConfig from "./auth.config";
import { consumeAcceptanceGrant } from "./lib/acceptance-grant";
import { db } from "./lib/db";
import { users } from "./lib/db/schema";
import {
  createVerificationToken,
  getVerificationTokenByEmail,
} from "./lib/db/queries/email-verification-tokens";
import { getUserByEmail, getUserById } from "./lib/db/queries/user";
import { sendWelcomeEmail } from "./lib/emails/ses";
import { hasJudgingInvite } from "./lib/judging/invites";
import { getPhaseState } from "./lib/phase";

declare module "next-auth" {
  interface Session {
    user: {
      role: UserRole;
      status: ApplicationStatus;
    } & DefaultSession["user"];
    /** Set only when this session began with a verified Google sign-in. */
    googleSubject?: string;
    googleEmail?: string;
  }
}

export const SESSION_COOKIE_NAME = "authjs.session-token";

export const { handlers, auth, signIn, signOut } = NextAuth({
  pages: {
    signIn: "/sign-in",
    error: "/sign-in",
  },
  logger: {
    error(error) {
      const cause = error.cause instanceof Error ? error.cause.message : "";
      // A cookie from another secret cannot be decrypted. Middleware deletes it.
      if (
        error.name === "JWTSessionError" ||
        cause.includes("no matching decryption secret")
      ) {
        return;
      }
      console.error("[auth][error]", error);
    },
  },
  cookies: {
    sessionToken: {
      name: SESSION_COOKIE_NAME,
    },
  },
  adapter: DrizzleAdapter(db),
  session: {
    strategy: "jwt",
  },
  callbacks: {
    async signIn({ account, user, profile }) {
      if (account?.provider !== "credentials") {
        const { features } = await getPhaseState();
        if (
          account?.provider === "google" &&
          profile &&
          "email_verified" in profile &&
          profile.email_verified === false
        ) {
          return false;
        }
        const email = user.email;
        if (!email) return false;

        // An invited judge can sign in with Google whatever the portal phase.
        const invited =
          account?.provider === "google" &&
          profile?.email_verified === true &&
          (!features.oauthSignIn || !features.userRegistration) &&
          (await hasJudgingInvite(email));
        if (!features.oauthSignIn && !invited) return false;

        const existingUser = await getUserByEmail(email);
        if (!existingUser && !features.userRegistration && !invited)
          return false;
        if (existingUser && !existingUser.emailVerified) {
          await markOauthEmailVerified(existingUser.id);
          // Unverified password accounts were never proven. Google just proved the email.
          if (account?.provider === "google" && existingUser.password) {
            await db
              .update(users)
              .set({ password: null })
              .where(eq(users.id, existingUser.id));
          }
        }

        return true;
      }

      // From here on: credentials users only
      if (!user.id) return false;

      const existingUser = await getUserById(user.id);

      if (!existingUser || !existingUser.email) {
        return false;
      }

      if (!existingUser.emailVerified) {
        const [existingToken] = await getVerificationTokenByEmail(
          existingUser.email,
        );

        if (existingToken) {
          return `/email-verification?token=${existingToken.id}&email=${existingUser.email}`;
        }

        const { tokenId, code } = await createVerificationToken(
          existingUser.email,
        );

        const result = await sendWelcomeEmail({
          name: existingUser.name,
          email: existingUser.email,
          token: tokenId,
          verificationCode: code,
        });

        if (!result.success) {
          console.error("Error sending verification email:", result.error);
          return false;
        }

        return `/email-verification?token=${tokenId}&email=${existingUser.email}`;
      }

      return true;
    },

    async session({ token, session }) {
      if (typeof token.googleSubject === "string")
        session.googleSubject = token.googleSubject;
      if (typeof token.googleEmail === "string")
        session.googleEmail = token.googleEmail;

      if (session.user) {
        if (token.sub) {
          session.user.id = token.sub;
        }

        if (token.email) {
          session.user.email = token.email;
        }

        if (token.role) {
          session.user.role = token.role as UserRole;
        }

        if (token.status) {
          session.user.status = token.status as ApplicationStatus;
        }

        session.user.name = token.name;
        session.user.image =
          typeof token.picture === "string" ? token.picture : null;
      }

      return session;
    },
    async jwt({ token, account, profile }) {
      // Present only at sign-in. Every new sign-in replaces what was here.
      if (account) {
        const verified =
          account.provider === "google" && profile?.email_verified === true;
        token.googleSubject = verified ? account.providerAccountId : undefined;
        token.googleEmail = verified ? profile?.email : undefined;
      }

      if (!token.sub) {
        return token;
      }

      let existingUser = await getUserById(token.sub);
      // A dev database swap keeps the old session id. Follow the email so the
      // session lands on the account in the database this server is using.
      if (!existingUser && token.email) {
        existingUser = await getUserByEmail(token.email);
        if (existingUser) token.sub = existingUser.id;
        // A remapped session never carries judging access with it.
        delete token.googleSubject;
        delete token.googleEmail;
      }

      if (!existingUser) return token;

      token.name = existingUser.name;
      token.email = existingUser.email;
      token.picture = existingUser.image ?? token.picture;
      token.role = existingUser.role as UserRole | "unassigned";
      token.status = existingUser.applicationStatus as
        | ApplicationStatus
        | "not_applied";

      return token;
    },
  },
  events: {
    async createUser({ user }) {
      if (!user.id) return;
      await markOauthEmailVerified(user.id);
      if (user.email) await consumeAcceptanceGrant(user.id, user.email);
    },
  },
  ...authConfig,
});

async function markOauthEmailVerified(userId: string) {
  await db
    .update(users)
    .set({ emailVerified: new Date() })
    .where(and(eq(users.id, userId), isNull(users.emailVerified)));
}

export const getCurrentUser = cache(async () => {
  const session = await auth();
  if (!session?.user) {
    return null;
  }
  return session.user;
});
