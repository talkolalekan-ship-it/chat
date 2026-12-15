# Chat — full-stack messaging app

A Next.js messaging application built from the supplied BibaTech chat starter.

## Included
- Email/password registration and sign-in using Better Auth
- PostgreSQL persistence with Drizzle ORM
- User-to-user contacts by email
- One-to-one text messages, stored message history, and read status
- Group creation and group text conversations with member access checks
- Text and image/video status uploads that automatically expire after 24 hours
- Authenticated Cloudinary upload signatures for chat media and status files (images, videos, audio, PDF; 25 MB app limit)
- Authenticated server-sent events for near-real-time message refresh
- Message edit/delete, replies, forwarding and emoji reaction persistence
- Browser-recorded voice notes
- Peer-to-peer WebRTC voice/video call setup, incoming/outgoing call UI, accept/reject, mute/camera controls and call history
- Short-lived TURN credentials when a coturn shared secret is configured
- Unread direct-message badges, online/last-seen presence and typing indicators
- Light/dark theme switch and browser notification opt-in
- Profile photo upload, registered-user search, group member management, block/report controls
- Protected account settings for profile, password changes, blocked contacts, theme and notification permission
- Email verification and password reset email delivery through Resend
- Responsive desktop/mobile chat interface
- SSE event delivery for messages, calls and signaling, with a periodic refresh fallback

## Stack
- Next.js App Router + React
- Better Auth
- PostgreSQL + Drizzle ORM
- Vercel for Next.js deployment
- Supabase-hosted PostgreSQL (using the existing Drizzle schema and Better Auth; Supabase Auth is not required)

## Deployment target

The recommended production setup is Vercel + Supabase PostgreSQL. Keep Better Auth as the authentication system. Supabase is used as the managed PostgreSQL host; do not enable Supabase Auth or migrate to Firestore. Cloudinary remains the media store and the configured TURN service supports calls. See [DEPLOYMENT.md](./DEPLOYMENT.md) before connecting production credentials.

## Run locally
1. Install Node.js 20 or newer.
2. Run `npm install`.
3. Copy `.env.example` to `.env.local` and fill in the values.
4. Back up your PostgreSQL database, then run `npm run db:push` to add/update the application tables and columns. Review the generated schema changes before applying them to an existing production database.
5. Run `npm run dev`.

## Required environment variables
- `DATABASE_URL`: PostgreSQL connection string.
- `BETTER_AUTH_SECRET`: a long, private random secret (32+ characters).
- `BETTER_AUTH_URL`: the exact application origin, including https in production.
- `RESEND_API_KEY` and `RESEND_FROM_EMAIL`: verified sender credentials for email verification and password reset.
- `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, and `CLOUDINARY_API_SECRET`: private media-storage credentials. Keep the API secret server-side.
- `TURN_URL` and `TURN_SHARED_SECRET`: optional TURN relay configuration; configure a coturn-compatible server using the same shared secret for reliable calls behind restrictive NAT/firewalls.

Never commit real secrets or a populated .env file.

## Deploy with Firebase App Hosting
1. Create or select a Firebase project and enable the Blaze plan if Firebase requires it for App Hosting.
2. In Firebase Console, open **Hosting & Serverless → App Hosting → Get started**.
3. Connect GitHub and select `talkolalekan-ship-it/chat`.
4. Set the app root directory to `/`, live branch to `main`, and enable automatic rollouts.
5. Add the required environment variables above in the backend's Environment settings. Store database credentials, Better Auth secret, Resend API key, Cloudinary API secret and TURN shared secret as secrets. Set `BETTER_AUTH_URL` to the App Hosting URL after Firebase creates the backend. TURN settings are optional but recommended for reliable calls.
6. Create the backend and monitor its first build/rollout in Firebase Console.

The app uses an external PostgreSQL database; Firebase App Hosting hosts the Next.js server. Database provisioning is a separate step. App Hosting's GitHub connection automatically builds new commits pushed to the selected branch.

## Current scope
The current implementation includes authenticated direct and group chat, message search, replies, forwarding, edit/delete and reactions, Cloudinary image/video/audio/PDF attachments, recorded voice notes, 24-hour text and media statuses with per-status audience selection, registered-user discovery, profile editing/photo upload, block/report tools, group member administration, unread counters, online/last-seen and typing indicators, account settings, password changes, browser message alerts, and WebRTC peer-to-peer voice/video calls with call history.

Email verification and password reset require Resend configuration. Media sharing requires Cloudinary configuration. TURN relay credentials are generated only when a coturn-compatible TURN server and shared secret are configured. Without TURN, calls can fail on restrictive networks. SSE provides server-to-client event delivery; it is not a WebSocket transport. Push notifications beyond browser message alerts, group profile pictures, account deletion, end-to-end encryption, and a full security review remain outstanding. Do not advertise any feature as production-ready until it has been tested with configured services and a real PostgreSQL database.
