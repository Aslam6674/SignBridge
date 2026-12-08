# SignBridge
Video calls with sign language recognition in English, Hindi and Telugu.

## Stack
Next.js 16, TypeScript, Tailwind, next-intl, Supabase (auth, Postgres, realtime), Vercel.

## Setup
1. `cd web && npm install`
2. Copy `.env.example` to `.env.local` and fill in your Supabase dev keys
3. `npm run dev` → http://localhost:3000

## Database
Migrations live in `supabase/migrations`. Apply with:
`npx supabase link --project-ref <ref>` then `npx supabase db push --remote`
Always check which project you're linked to before pushing.

## Environments
- Production: Vercel `main` + signbridge-prod
- Preview and local: signbridge-dev