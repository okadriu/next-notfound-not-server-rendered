# Next.js — `notFound()` renders the not-found UI on the client, so the initial HTML is empty

Minimal reproduction for [#62228](https://github.com/vercel/next.js/issues/62228).

Two URLs return `404` in this app, and both resolve to the **same** `app/not-found.js`.
One is server-rendered. The other is not:

| URL                | how the 404 happens    | `<html>` in the initial HTML       | stylesheets | not-found UI |
| ------------------ | ---------------------- | ---------------------------------- | ----------- | ------------ |
| `/does-not-exist`  | unmatched URL          | `<html lang="en" data-theme="dark">` | 1           | **yes**      |
| `/product/999`     | `notFound()` in a page | `<html id="__next_error__">`        | **0**       | **no**       |

For `/product/999` the response body contains only `<script>` tags with the RSC flight
payload. There is no `<html lang>`, no `<h1>`, no `<link rel="stylesheet">` — the entire
404 page is assembled on the client.

The HTTP status is correct (`404`) and Next.js does inject
`<meta name="robots" content="noindex">`, so this is **not** an indexation problem. What is
affected is anything that reads the initial HTML: a visitor with JavaScript disabled sees a
blank, unstyled page, and everyone else sees one until hydration completes.

## The app

```
app/globals.css          html[data-theme="dark"] body { background-color: rgb(4, 5, 6) }
app/layout.js            root layout — <html lang="en" data-theme="dark">, imports globals.css
app/not-found.js         one not-found component, reached by both paths, renders NOT_FOUND_UI_MARKER
app/page.js              links to the three URLs
app/product/[id]/page.js /product/1 exists; anything else calls notFound()
verify.mjs               checks the initial HTML of both paths (no dependencies)
```

Plain JavaScript, no TypeScript, no proxy, no route groups, no `cacheComponents`, no
`experimental` flags. `app/product/[id]` is the only dynamic route.

## Reproduce

```bash
pnpm install
pnpm build
pnpm start
```

Then, in a second terminal:

```bash
pnpm verify
```

```
url               how                       status  <html>                              data-theme  css  not-found UI in HTML
------------------------------------------------------------------------------------------------------------------
/does-not-exist   unmatched URL             404     <html lang="en" data-theme="dark">  yes         1    yes
/product/999      notFound() in a page      404     <html id="__next_error__">          NO          0    NO

/product/999 (notFound() in a page) returned 404 with no server-rendered not-found UI.

1 of 2 404 path(s) served no not-found UI in the initial HTML.
```

`verify.mjs` uses plain `fetch` and exits non-zero. It matches `<h1>NOT_FOUND_UI_MARKER</h1>`
as an element rather than as a substring on purpose: the marker string also appears inside
the embedded flight payload, so a substring test passes for both rows and proves nothing.

The same thing without the script:

```bash
curl -s localhost:3000/product/999 | grep -o '<html[^>]*>'
# <html id="__next_error__">

curl -s localhost:3000/does-not-exist | grep -o '<html[^>]*>'
# <html lang="en" data-theme="dark">
```

## Expected

A `notFound()` response contains the not-found UI in the initial HTML, inside the root
layout, as the unmatched-URL path already does in this same app.

## After hydration it is correct — the gap is server rendering only

Measured in Chromium on `/product/999`, 2.5 s after load, on `next@16.3.1`:

| | initial HTML | after hydration |
| --- | --- | --- |
| `<html>` | `<html id="__next_error__">` | `<html lang="en" data-theme="dark">` |
| `data-theme` | absent | `dark` |
| `<link rel="stylesheet">` | 0 | 1 |
| `NOT_FOUND_UI_MARKER` visible | no | yes |
| `getComputedStyle(body).backgroundColor` | — | `rgb(4, 5, 6)` |

So the not-found component, the root layout and the stylesheet all arrive — just not in the
response. This is worth stating explicitly because it is easy to load the page in a browser,
see a correct 404, and conclude there is nothing wrong.

## Version comparison

Same app, same steps, only `next` changed. `unmatched` and `notFound()` are the
"not-found UI in HTML" column from `pnpm verify`:

| next                 | unmatched URL | `notFound()` |
| -------------------- | ------------- | ------------ |
| 15.5.23              | yes           | **no**       |
| 16.2.12              | yes           | **no**       |
| 16.3.0               | yes           | **no**       |
| 16.3.1               | yes           | **no**       |
| 16.3.1-canary.17     | yes           | **no**       |

Unchanged across all five, including the current `canary`, so this is long-standing
behaviour rather than a regression — consistent with #62228 being open since 2024-02-19.
The installed version was re-read from `next/package.json` after every install, because a
package manager that refuses a version can silently leave the previous one in place and turn
the whole matrix into a measurement of one version.

`package.json` is pinned to `16.3.1`. To check another:
`pnpm add next@<version> && rm -rf .next && pnpm build && pnpm start`.

## What does not change it

Each variation applied to this app on `16.3.1`, one at a time, then reverted. `ui` is
whether the not-found UI appears in the initial HTML of `/product/999`:

| variation                                                     | `<html>`                    | css | ui |
| ------------------------------------------------------------- | --------------------------- | --- | -- |
| baseline (root layout + root `not-found.js`)                  | `<html id="__next_error__">` | 0   | no |
| `experimental.globalNotFound: true` + `app/global-not-found.js` | `<html id="__next_error__">` | 0   | no |
| `generateStaticParams` including `999` (`notFound()` at build time) | `<html id="__next_error__">` | 0   | no |
| segment-level `app/product/[id]/not-found.js`                 | `<html id="__next_error__">` | 0   | no |

The `global-not-found.js` row matters because the
[docs](https://nextjs.org/docs/app/api-reference/file-conventions/not-found) name it as the
answer when "you can't build a 404 page using a combination of `layout.js` and
`not-found.js`". It does not cover this case — by its own definition it applies "when a
requested URL doesn't match any route at all", which is the row that already works.

Also measured, in a separate app of the same shape: removing the root layout entirely and
making the root layout a top-level dynamic segment (`app/[locale]/layout.js`, the
multiple-root-layouts shape) changes nothing either, and neither does using a static
top-level segment (`app/de/layout.js`).

## Where it comes from — a lead, not a confirmed cause

`getErrorRSCPayload()` in `node_modules/next/dist/server/app-render/app-render.js`
(line 1281 in `16.3.0`) builds the error shell as a hardcoded, empty document:

```js
const seedData = [
  createElement('html', { id: '__next_error__' },
    createElement('head', null),
    createElement('body', null, /* dev-only error template, otherwise null */)),
  {}, null, false, null
];
```

[#88491](https://github.com/vercel/next.js/pull/88491) quotes the same code and proposes
rendering the real not-found tree for 404s. **This has not been verified as the cause** — no
patched build was tested here.

The one workaround reported in the issue thread — removing a `Suspense` boundary — was
**not** tested in this reproduction. This app has no `Suspense` boundary and no `loading.js`
and still reproduces.

## Related

- [#62228](https://github.com/vercel/next.js/issues/62228) — the open issue this reproduces.
- [#95613](https://github.com/vercel/next.js/issues/95613) — same symptom, closed by the bot
  for a missing reproduction link rather than fixed.
- [#88491](https://github.com/vercel/next.js/pull/88491) — open, unreviewed, CI failing.

## Documentation

Two statements on the current docs pages (both `version: 16.3.1`) describe the hydrated
result, and hold only after hydration on this path:

- [`not-found.js`](https://nextjs.org/docs/app/api-reference/file-conventions/not-found):
  "Because it renders inside your root layout, the quickest way to match an explicit theme is
  to add a higher-specificity rule pair in your global stylesheet, scoped to your theme
  selector". In the initial HTML of a `notFound()` response there is neither the stylesheet
  nor the `data-theme` attribute the selector needs — `app/globals.css` in this repository is
  exactly that recommended rule pair.
- [`notFound`](https://nextjs.org/docs/app/api-reference/functions/not-found): the only
  trade-off it names for a 404 is the HTTP status code, and this response carries the correct
  `404`. That the body arrives empty is not mentioned on either page.
