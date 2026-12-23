This is a [Next.js](https://nextjs.org) project bootstrapped with [`create-next-app`](https://nextjs.org/docs/app/api-reference/cli/create-next-app).

## Getting Started

First, run the development server:

```bash
npm run dev
# or
yarn dev
# or
pnpm dev
# or
bun dev
```

Open [http://localhost:3000](http://localhost:3000) with your browser to see the result.

You can start editing the page by modifying `app/page.tsx`. The page auto-updates as you edit the file.

This project uses [`next/font`](https://nextjs.org/docs/app/building-your-application/optimizing/fonts) to automatically optimize and load [Geist](https://vercel.com/font), a new font family for Vercel.

## Learn More

To learn more about Next.js, take a look at the following resources:

- [Next.js Documentation](https://nextjs.org/docs) - learn about Next.js features and API.
- [Learn Next.js](https://nextjs.org/learn) - an interactive Next.js tutorial.

You can check out [the Next.js GitHub repository](https://github.com/vercel/next.js) - your feedback and contributions are welcome!

## Rehearsal reader on Cloudflare

From the repository root, check the rehearsal target without credentials or an upload.

```sh
pnpm -C packages/web run deploy:rehearsal --dry-run
```

Each run builds with `CLOUDFLARE_ENV=rehearsal`, checks the generated
`dist/server/wrangler.json`, and gives Wrangler a private copy of that build.
The only address is <https://holocron-web-rehearsal.justin-d51.workers.dev>.
There are no routes or preview URLs. `SELF` points back to this reader and
`ARCHIVE` calls `PublicReader` on `holocron-archive-rehearsal`. The reader
has static assets and version metadata. It has no home-device origin, sign-in
database, direct storage bindings or reader secrets.

If the check refuses a setting, correct `env.rehearsal` in `wrangler.jsonc`
and rerun the dry run. Both builds write to the same directory, so always
use the rehearsal command to rebuild and check before deploying.

To test both builds, the refusal cases and the local withdrawn page without
deploying, run `node --test packages/web/e2e/oc-links-open-on-cloud-archive/rehearsal-reader.test.mjs`
from the repository root.

Before deploying, obtain the owner's Cloudflare authorization and deploy the
archive code that exports `PublicReader` to `holocron-archive-rehearsal` first.
With that entrypoint in place and an authorized Wrangler session, run

```sh
pnpm -C packages/web run deploy:rehearsal
```

The link check verifies the rehearsal reader after deployment. To undo the
deployment, delete only `holocron-web-rehearsal`. It owns no stored data.

## Deploy on Vercel

The easiest way to deploy your Next.js app is to use the [Vercel Platform](https://vercel.com/new?utm_medium=default-template&filter=next.js&utm_source=create-next-app&utm_campaign=create-next-app-readme) from the creators of Next.js.

Check out our [Next.js deployment documentation](https://nextjs.org/docs/app/building-your-application/deploying) for more details.

## Generated route types

`.next/types` is regenerated with `pnpm --filter @holocron/web exec next typegen` (the one
generator this package uses). If `typecheck` reports TS2305s in `.next/types/validator.ts`,
delete `.next/types` and re-run that command — do not hand-edit generated files.
`vinext build` (build:worker) rewrites `.next/types` in its own shape and breaks
typecheck; re-run `next typegen` after any build:worker before committing.
