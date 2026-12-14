# Chat — real-time messaging foundation

A full-stack Next.js messaging application built on the supplied BibaTech chat starter. The starter uses Better Auth for email/password authentication and PostgreSQL for durable users, contacts, and messages.

## Stack
- Next.js App Router + React
- Better Auth
- PostgreSQL + Drizzle ORM
- Firebase App Hosting deployment target (server-rendered Next.js)

## Required environment variables
- `DATABASE_URL` — PostgreSQL connection string
- `BETTER_AUTH_SECRET` — long random secret (at least 32 characters)
- `BETTER_AUTH_URL` — deployed application origin, e.g. the Firebase App Hosting URL

## Local development
1. Install dependencies with `pnpm install`.
2. Configure `.env.local` with the variables above.
3. Apply the database schema using the migration workflow.
4. Run `pnpm dev`.

The repository is being populated from the supplied starter. Do not put secrets in Git.