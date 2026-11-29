# CampaignTrack

Capital campaign tracking for nonprofit development teams: campaigns, phases, donors, pledges, gifts and cultivation activity.

Built with Next.js 16 (App Router), Clerk for sign-in, and Convex for the database and backend functions.

## Roles

- **CampaignDirector:** full access, manages users.
- **DevelopmentOfficer:** works their assigned donors.
- **BoardMember:** dashboard and campaign progress.
- **DataEntry:** records gifts and pledges.

New sign-ups get an inactive DataEntry account and see a "Waiting for access" screen until a Campaign Director activates them on the Users page.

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
   npx convex run users:activateDirector '{"email":"you@yourorg.org"}' --prod
   ```
   After that, manage everyone else from the app.

## Weekly workflow

- **Today:** one call list. Lapsed donors (LYBUNT, SYBUNT), pledges due or behind, first gifts to thank, letters waiting, upgrade candidates. Log a call in one tap.
- **Acknowledgments:** pick pending gifts, preview the letters, print or email them, mark them sent. Year-end statements per donor or for the whole year.
- **Settings > Organization & letters:** legal name, EIN, signer and the letter wording. Merge fields like `{{firstName}}` fill in per gift. The standard wording is a starting point; have your own advisor review it.
- **Import & Export:** bring donors and gifts in from a CSV (Bloomerang, Little Green Light and DonorPerfect headers are recognized), with duplicate checks before anything is written. Directors can export everything back out.

## Email (optional)

Letters can go out by email through [Resend](https://resend.com). Set both on the Convex deployment:

```bash
npx convex env set RESEND_API_KEY re_... --prod
npx convex env set EMAIL_FROM "Your Org <gifts@yourorg.org>" --prod
```

Without them, every email is still recorded on the Outbox page as "Logged", so you can see what would have gone out. `EMAIL_FROM` must be on a domain you verified in Resend.

Sample data for a dev deployment (skips if users exist): `npx convex run seed:seedDatabase`.
