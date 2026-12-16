import { betterAuth } from "better-auth";
import { emailOTP, username } from "better-auth/plugins";
import { passkey } from "@better-auth/passkey";
import { pool } from "@/lib/db";
import { sendAppEmail } from "@/lib/email";

export const auth = betterAuth({
  database: pool,
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  emailAndPassword: {
    enabled: true,
    autoSignIn: true,
    requireEmailVerification: false,
  },
  user: {
    additionalFields: {
      phoneNumber: { type: "string", required: true, input: true },
    },
  },
  plugins: [
    passkey({ rpName: "Chat", rpID: "chat-73.vercel.app", origin: "https://chat-73.vercel.app" }),
    username({
      minUsernameLength: 10,
      maxUsernameLength: 15,
      usernameValidator: (value) => /^\d{10,15}$/.test(value),
      immutableUsername: true,
      displayUsername: false,
    }),
    emailOTP({
      otpLength: 6,
      expiresIn: 300,
      allowedAttempts: 5,
      disableSignUp: true,
      async sendVerificationOTP({ email, otp, type }) {
        const subject = type === "sign-in" ? "Your Chat sign-in code" : "Your Chat password reset code";
        const purpose = type === "sign-in" ? "sign in to your Chat account" : "reset your Chat password";
        await sendAppEmail({
          to: email,
          subject,
          html: `<div style="font-family:Arial,sans-serif;max-width:520px;margin:auto"><h2>Chat</h2><p>Use this code to ${purpose}:</p><p style="font-size:30px;font-weight:700;letter-spacing:8px">${otp}</p><p>This code expires in 5 minutes. Never share it with anyone.</p><p>If you did not request this code, you can ignore this email.</p></div>`,
        });
      },
    }),
  ],
  session: { expiresIn: 60 * 60 * 24 * 30, updateAge: 60 * 60 * 24 },
});
