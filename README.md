# CampaignTrack

Capital campaign tracking for nonprofit development teams: campaigns, phases, donors, pledges, gifts and cultivation activity.

Built with Next.js 16 (App Router), Clerk for sign-in, and Convex for the database and backend functions.

## Roles

- **CampaignDirector:** full access, manages users.
- **DevelopmentOfficer:** works their assigned donors.
- **BoardMember:** dashboard and campaign progress.
- **DataEntry:** records gifts and pledges.

npx convex run users:activateDirector '{"email":"you@yourorg.org"}' --prod

## Local development

```bash
npm ci
cp .env.example .env.local   # fill in your dev Convex and Clerk values
npx convex dev               # pushes functions and keeps them in sync
npm run dev
```

## Production setup

1. **Clerk:** create a production instance on your own domain, add a JWT template named `convex`, and copy its issuer URL.
2. **Convex:** create a production deployment, then:
   ```bash
   npx convex env set CLERK_JWT_ISSUER_DOMAIN https://clerk.<your-domain> --prod
   npx convex deploy
   ```
3. **Vercel:** set the variables in `.env.example` for Production, pointing at the production Convex URL and the `pk_live_`/`sk_live_` Clerk keys.
4. **First admin:** sign in once on the live site, then activate yourself from the CLI:
   ```bash
   New sign-ups get an inactive DataEntry account and see a "Waiting for access" screen until a Campaign Director activates them on the Users page.
   ```
   After that, manage everyone else from the app.

Sample data for a dev deployment (skips if users exist): `npx convex run seed:seedDatabase`.
