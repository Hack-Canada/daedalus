import bcrypt from "bcryptjs";
import type { NextAuthConfig } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import GitHub from "next-auth/providers/github";
import Google from "next-auth/providers/google";

import { allow, source } from "./lib/admission";
import { getUserByEmail } from "./lib/db/queries/user";
import { LoginSchema } from "./lib/validations/login";

export default {
  providers: [
    Google({
      clientId: process.env.GOOGLE_CLIENT_ID!,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET!,
      // Google verifies the email, so the same address can attach to an existing user.
      allowDangerousEmailAccountLinking: true,
    }),
    GitHub({
      clientId: process.env.GITHUB_CLIENT_ID!,
      clientSecret: process.env.GITHUB_CLIENT_SECRET!,
      // GitHub appends iss=https://github.com/login/oauth. This Auth.js
      // version otherwise checks that value against https://authjs.dev.
      issuer: "https://github.com/login/oauth",
    }),
    Credentials({
      async authorize(credentials, request) {
        const validatedCredentials = LoginSchema.safeParse(credentials);

        if (!validatedCredentials.success) {
          return null;
        }

        const email = validatedCredentials.data.email.toLowerCase();
        if (
          !(await allow("credentials-source", source(request), 600, 60)) ||
          !(await allow("credentials", email, 10, 300))
        )
          return null;
        const user = await getUserByEmail(email);

        if (!user || !user.password) return null;

        const passwordsMatch = await bcrypt.compare(
          credentials.password as string,
          user.password,
        );

        if (passwordsMatch) {
          return user;
        }

        return null;
      },
    }),
  ],
} satisfies NextAuthConfig;
