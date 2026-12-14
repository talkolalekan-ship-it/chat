import { betterAuth } from "better-auth";
import { pool } from "@/lib/db";
import { sendAppEmail } from "@/lib/email";
export const auth = betterAuth({
  database: pool,
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  emailAndPassword: {
    enabled: true,
    autoSignIn: true,
    requireEmailVerification: !!process.env.RESEND_API_KEY,
    sendResetPassword: async ({ user, url }) => {
      await sendAppEmail({to:user.email,subject:"Reset your Chat password",html:`<p>Hello ${user.name},</p><p>We received a request to reset your Chat password.</p><p><a href="${url}">Choose a new password</a></p><p>If you did not request this, you can ignore this email.</p>`});
    }
  },
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }) => {
      await sendAppEmail({to:user.email,subject:"Verify your Chat email",html:`<p>Hello ${user.name},</p><p>Please verify your email address to secure your Chat account.</p><p><a href="${url}">Verify email address</a></p>`});
    }
  },
  session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24 }
});