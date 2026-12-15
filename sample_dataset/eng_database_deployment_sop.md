# Engineering Standard Operating Procedure: Database & API Deployment

## 1. Environment & Credentials
- Staging database URL: `postgresql://svc_readonly:***REDACTED***@staging-db.internal:5432/app`
- Production deployments must use **Prisma Accelerate / Connection Pooling** with maximum 20 active connections per worker instance.
- Production API keys must be rotated every **90 days**.

## 2. Deployment Protocol
- All code merged into `main` branch must pass `npm run build` and `tsc --noEmit` without errors.
- Schema changes require running `prisma migrate dev` in development and `prisma migrate deploy` in staging.
- Vector search queries run using Cosine Similarity scoring over vector embeddings stored as JSON.

## 3. Key Personnel
- Lead Architect: **Junead** (`junead@memora.internal`)
- Lead DevOps Engineer: **Alex Rivera** (`alex.r@memora.internal`)
