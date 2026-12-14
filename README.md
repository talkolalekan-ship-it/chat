# Chat — full-stack messaging app

A Next.js messaging application built from the supplied BibaTech chat starter.

## Included
- Email/password registration and sign-in using Better Auth
- PostgreSQL persistence with Drizzle ORM
- User-to-user contacts by email
- One-to-one text messages, stored message history, and read status
- Group creation and group text conversations with member access checks
- Text status updates that automatically expire after 24 hours
- Database models for message reactions and user profiles/status media (media upload flow still requires storage integration)
- Responsive desktop/mobile chat interface
- Message list refreshes every four seconds (polling; not WebSocket push yet)

## Stack
- Next.js App Router + React
- Better Auth
- PostgreSQL + Drizzle ORM
- Firebase App Hosting for server-rendered Next.js deployment

## Run locally
1. Install Node.js 20 or newer.
2. Run `npm install`.
3. Copy `.env.example` to `.env.local` and fill in the values.
4. Run `npm run db:push` to create/update the PostgreSQL tables.
5. Run `npm run dev`.

## Required environment variables
- `DATABASE_URL`: PostgreSQL connection string.
- `BETTER_AUTH_SECRET`: a long, private random secret (32+ characters).
- `BETTER_AUTH_URL`: the exact application origin, including https in production.

Never commit real secrets or a populated .env file.

## Deploy with Firebase App Hosting
1. Create or select a Firebase project and enable the Blaze plan if Firebase requires it for App Hosting.
2. In Firebase Console, open **Hosting & Serverless → App Hosting → Get started**.
3. Connect GitHub and select `talkolalekan-ship-it/chat`.
4. Set the app root directory to `/`, live branch to `main`, and enable automatic rollouts.
5. Add the three environment variables above in the backend's Environment settings. Store `DATABASE_URL` and `BETTER_AUTH_SECRET` as secrets; set `BETTER_AUTH_URL` to the App Hosting URL after Firebase creates the backend.
6. Create the backend and monitor its first build/rollout in Firebase Console.

The app uses an external PostgreSQL database; Firebase App Hosting hosts the Next.js server. Database provisioning is a separate step. App Hosting's GitHub connection automatically builds new commits pushed to the selected branch.

## Current scope
The current implementation includes authenticated direct text chat, group text chat, and 24-hour text statuses. Message refresh still uses polling. Voice notes, image/video/document uploads, voice/video calls, typing indicators, online presence, push notifications, and reaction controls are not yet implemented. The database includes initial reaction and status-media fields, but those do not mean the corresponding user-facing features are complete. Media storage, realtime transport, call signaling, and end-to-end security review are still required before public launch.
