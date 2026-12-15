"use client";
import { createAuthClient } from "better-auth/react";
import { emailOTPClient, usernameClient } from "better-auth/client/plugins";
import type { auth } from "@/lib/auth";
export const authClient = createAuthClient<typeof auth>({
  plugins: [usernameClient({ displayUsername: false }), emailOTPClient()],
});
