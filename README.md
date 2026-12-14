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
- Firebase App Hosting for server-rendered Next.js deployment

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
The current implementation includes direct and group text chat, 24-hour text and media statuses, signed Cloudinary media uploads, SSE message event delivery, message edit/delete/reactions, registered-user search, profile text editing, and block/report controls. Email delivery and media storage require the environment variables above. SSE provides server-to-client event delivery; it is not a WebSocket transport. Push notifications beyond browser message alerts, group profile pictures, granular status privacy controls beyond per-status audience selection, account deletion, advanced security controls, and end-to-end encryption are not yet complete. WebRTC calls currently use peer-to-peer signaling with public STUN by default; for reliable connections across restrictive networks, configure and test a TURN relay. Browser notifications currently cover new messages while the page is hidden; incoming-call notifications still need a dedicated notification flow. These features must not be advertised as available until implemented and tested. Complete the remaining items and run a full security review before public launch.
