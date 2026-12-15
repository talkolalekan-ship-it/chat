# Deploy Chat with Vercel + Supabase PostgreSQL

This project keeps **Next.js + Better Auth + Drizzle ORM + PostgreSQL**.

- Vercel hosts the Next.js application.
- Supabase hosts PostgreSQL only. Better Auth remains the only authentication system.
- Cloudinary stores uploaded chat media and profile/status images.
- A TURN server is optional for more reliable WebRTC calls.

Do not switch the existing Better Auth accounts to Supabase Auth, and do not move the database to Firestore.

## 1. Create the Supabase database

1. Create a Supabase project.
2. Choose a database region close to the expected users.
3. Open **Project Settings → Database → Connect**.
4. Copy the PostgreSQL connection string. For a serverless Vercel deployment, use the Supabase pooler connection option recommended in the Supabase dashboard. Keep the password private.
5. Set this connection string as `DATABASE_URL` in Vercel.

If an existing PostgreSQL database already contains Chat accounts or messages, back it up first and migrate/restore that data into Supabase before pointing the deployed app at it. A new Supabase project starts with an empty database; it does not automatically contain existing users.

## 2. Connect the existing GitHub repository to Vercel

1. Open https://vercel.com/new.
2. Import `talkolalekan-ship-it/chat`.
3. Keep the root directory as `./`.
4. Keep the framework preset as Next.js.
5. Add the environment variables below before the first production deployment.
6. Deploy from the `main` branch.

Vercel automatically builds future commits pushed to the connected production branch.

## 3. Environment variables

Set these in **Vercel → Project → Settings → Environment Variables**. Add them to Production and Preview only when each environment has its own correctly configured database and services.

Required for the application and database:

- `DATABASE_URL` — Supabase PostgreSQL connection string.
- `BETTER_AUTH_SECRET` — a private random secret of at least 32 characters.
- `BETTER_AUTH_URL` — exact deployed origin, for example `https://your-project.vercel.app`.

Email delivery for Gmail sign-in codes and password-reset codes:

- `RESEND_API_KEY`
- `RESEND_FROM_EMAIL` — sender address on a domain verified with Resend.

Authentication behavior:

- New accounts register with a full international phone number (E.164 format, such as `+2348012345678`), Gmail address, name, and password. Registration does not require a phone OTP.
- Phone + password sign-in uses Better Auth's username plugin; the normalized phone digits are the login username.
- Forgot-password codes and optional Gmail-code sign-in use Better Auth Email OTP. Codes expire after 5 minutes and allow up to 5 attempts.
- The `user` table includes the Better Auth `username` column and retains the existing `phoneNumber` column. Existing users are not assigned phone numbers automatically; they can continue using email until a safe phone-number linking flow is provided.

Media uploads:

- `CLOUDINARY_CLOUD_NAME`
- `CLOUDINARY_API_KEY`
- `CLOUDINARY_API_SECRET`

For background Web Push notifications, generate a VAPID key pair with `npx web-push generate-vapid-keys` and set:

- `VAPID_PUBLIC_KEY`
- `VAPID_PRIVATE_KEY` — keep this secret.
- `VAPID_SUBJECT` — a contact URI such as `mailto:admin@your-domain.com`.

For reliable WebRTC calling across restrictive networks, configure a TURN service:

- `TURN_URL`
- `TURN_SHARED_SECRET`

Do not expose database passwords, Better Auth secrets, Cloudinary API secrets, Resend keys, or TURN shared secrets in any `NEXT_PUBLIC_*` variable or browser code.

## 4. Apply the database schema safely

Before changing a database that contains real data:

1. Make a database backup.
2. Confirm that `DATABASE_URL` points to the intended Supabase database.
3. Review the Drizzle schema changes against the live schema.
4. Run `npm run db:push` from a trusted local environment using that connection string.
5. Verify the existing `user`, `session`, `account`, `verification`, and message tables and records are still present. The new `push_subscriptions` table stores one subscription per browser/device.

Do not run schema push against a database containing important data without a backup and a review of the proposed changes.

## Install Chat on a phone

After the app is deployed over HTTPS:

- **Android (Chrome):** open the Chat website, tap the browser menu, then choose **Install app** or **Add to Home screen** when available.
- **iPhone/iPad (Safari):** open the Chat website, tap **Share**, then **Add to Home Screen**.
- Open the installed app and sign in. Tap **Alerts** once to allow notifications and register that device for background Web Push.

Push support depends on browser and operating-system support. iOS web push is available for web apps added to the Home Screen on supported iOS versions. Users must grant notification permission.

## 5. Verify after deployment

Use two separate test accounts and two devices or browser profiles. Verify:

- Sign up, email verification, sign in, sign out, and password reset.
- Direct and group text messages persist after reload.
- Images, videos, audio and PDF uploads work with Cloudinary configured.
- Group membership checks prevent non-members from reading or sending group messages.
- Statuses disappear after their 24-hour expiry.
- Background push requires VAPID keys, HTTPS, browser notification permission, and the new `push_subscriptions` table. Each device must press Alerts in the app to subscribe.
- Voice and video calls work on separate networks. If calls fail to connect, configure and test TURN credentials.
- Mobile and desktop layouts work at the deployed domain.

A successful Vercel build proves that the project compiles; it does not prove that the database, email, media storage, notifications, or WebRTC services are configured correctly.

## Current implementation notes

- Message events use authenticated Server-Sent Events with a polling fallback; this is not a managed WebSocket service.
- WebRTC call signaling is stored in PostgreSQL. Peer-to-peer media may need a TURN relay depending on network conditions.
- Web Push is implemented for direct messages, group messages/attachments, and incoming calls. It requires VAPID keys and a device subscription; browser/OS delivery behavior varies.
- Notification preferences/muting, service-worker offline caching, end-to-end encryption, and account deletion workflows are not implemented. Notification clicks currently open the app root rather than selecting a particular conversation.
