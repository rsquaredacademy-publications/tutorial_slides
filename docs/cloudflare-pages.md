# Cloudflare Pages preparation

Netlify continues publishing the repository root with no build. The Pages build
only writes the ignored `dist-pages/` directory; it does not edit published assets.
No hosting configuration or DNS changes are part of this preparation.

## Build and preview

Use Node.js 22 or later, Git, and a complete checkout:

```powershell
node scripts/build-pages.mjs
npx wrangler pages dev dist-pages --port 4184
```

Pages build command: `node scripts/build-pages.mjs`.
Build output directory: `dist-pages`.
The output is recreated on each build. Only tracked published files are copied;
add new public assets to Git before building. Build scripts, this document,
`.gitignore`, `.git`, `.wrangler`, and `dist-pages` are excluded. Do not exclude
`.Rproj`, `.Rmd`, README, or data files: live checks on 2026-12-22 show Netlify
serves them. Nested package manifests and slide dependencies are kept too.

Every file is written from its Git blob at `HEAD` (`git cat-file --batch`), not
from the checkout, so the output is byte-equal to what Git holds and Netlify
serves, also on Windows checkouts with `core.autocrlf=true` (381 files there
have CRLF in the checkout and LF in Git). Commit a change before building it.

Every file larger than 25 MiB (26,214,400 bytes) is omitted and gets an explicit
302 in `dist-pages/_redirects` pointing at the same repository path under
`https://raw.githubusercontent.com/rsquaredacademy-publications/tutorial_slides/master/`.
The current oversized files are `mba/transaction_data.csv` and
`sql/northwind.sqlite`; `mba/online-retail.csv` fits and stays local.
Raw responses use `text/plain; charset=utf-8` for the CSV and
`application/octet-stream` for SQLite. These targets track `master`; future
changes there affect downloads independently of the Pages build.

There is no checked-in site `404.html`; Netlify shows its own branded default
page with HTTP 404. Pages must not serve Netlify's page, so the build copies the
plain Rsquared Academy page `scripts/pages-404.html` to the output as `404.html`
unless a public root 404 already exists. A top-level 404 is required to disable Pages' default SPA
fallback, so missing paths continue returning 404 instead of the home page.

Pages automatically redirects `.html` URLs to extensionless paths (and
`index.html` to directory paths). Existing slide links still resolve, but the
intermediate redirect/visible canonical URL can differ from Netlify. Local
checks should follow redirects when checking slide content. The extensionless
`/visualization/ggplot2/guides-legends` sitemap URL maps to
`visualization/ggplot2/guides-legends.html`.

## Later deployment (not executed)

Direct Upload command, after separate authorization to deploy:

```powershell
npx wrangler pages deploy dist-pages --project-name rsq-slides --branch main
```

`main` above is the Pages production branch label, not an instruction to switch
the checkout branch. Provisioning, credentials, domain attachment, and DNS flip
are separate work. Keep Netlify working until that migration is approved.

R2 with a public bucket/custom domain is a later option for large downloads;
it needs Aravind's approval before provisioning, upload, or redirect changes.
For now the generated 302s use GitHub raw.

References: [Pages serving and 404 behavior](https://developers.cloudflare.com/pages/configuration/serving-pages/),
[asset limits and R2](https://developers.cloudflare.com/pages/platform/limits/),
and [redirect syntax](https://developers.cloudflare.com/pages/configuration/redirects/).
