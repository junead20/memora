# Memora: Vercel frontend + Render API

This repository is a full-stack Next.js app: its pages and `/api/*` handlers live
in the same project. Render runs the Next.js service, and the Vercel deployment
serves the UI while proxying every `/api/*` request to Render. This keeps browser
requests on the Vercel origin, which is important for Auth.js cookies.

## 1. Create the database and Render service

1. Push this repository to GitHub (there is no Git remote configured in this checkout).
2. In Render, create a PostgreSQL database. Keep its internal and external
   connection strings private.
3. In Render, create a Blueprint from the GitHub repository and use `render.yaml`.
   Set `DATABASE_URL` to the Render database's **internal** connection string.
4. Set `AUTH_SECRET` to a newly generated random secret. Use the same value on
   Vercel. Set `AUTH_URL` and `NEXTAUTH_URL` to the eventual Vercel site origin,
   for example `https://your-memora.vercel.app` (no `/api/auth` suffix).
5. Set `EMAIL_CREDENTIALS_ENCRYPTION_KEY` to a base64-encoded 32-byte key. Keep
   this key stable; it is used to decrypt organization SMTP credentials stored
   in the database. Set `OPENAI_API_KEY` if you want hosted embeddings and chat.
6. Deploy Render and copy the service URL, for example
   `https://memora-backend.onrender.com`.

## 2. Deploy the Vercel frontend

1. Import the same GitHub repository into Vercel. Vercel detects Next.js
   automatically.
2. Add these environment variables to the Vercel project:
   - `API_BACKEND_URL`: the Render service origin, with no trailing slash.
   - `DATABASE_URL`: the Render database's **external** connection string. The
     Vercel server uses it to validate Auth.js sessions while rendering protected
     pages. It is server-only and must not use a `NEXT_PUBLIC_` prefix.
   - `AUTH_SECRET`: the same value configured on Render.
   - `AUTH_URL` and `NEXTAUTH_URL`: the Vercel site origin.
3. Deploy Vercel. `API_BACKEND_URL` is read during the build, so redeploy after
   changing it.

## 3. Final checks

- Visit the Vercel URL, create an organization, and sign in.
- Upload an approved document and ask a question whose answer is in it.
- Test password reset after configuring an email sender from the app's settings.
- Keep `DATABASE_URL`, `AUTH_SECRET`, OpenAI credentials, and the email encryption
  key in provider environment settings only. Never commit them to Git.

The Render service is the API target but is still a Next.js service, not a separate
Express server. The `/api/*` Vercel rewrite is configured in `next.config.ts` and
is disabled locally and on Render when `API_BACKEND_URL` is unset.
