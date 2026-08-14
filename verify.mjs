// Checks the initial HTML of both 404 paths. No dependencies — plain fetch.
//
// Run against a running `next start` (default http://localhost:3000):
//   pnpm build && pnpm start
//   pnpm verify
//
// Exits non-zero when a 404 response carries no server-rendered not-found UI.

const BASE = process.env.BASE_URL ?? "http://localhost:3000";

const CASES = [
  { url: "/does-not-exist", how: "unmatched URL" },
  { url: "/product/999", how: "notFound() in a page" },
];

const count = (haystack, needle) => haystack.split(needle).length - 1;

// The marker inside a real element, not merely somewhere in the payload: the RSC
// flight data embedded in <script> tags contains the string too, so a plain
// substring test would pass for both cases and prove nothing.
const renderedMarker = (html) =>
  count(html, "<h1>NOT_FOUND_UI_MARKER</h1>") > 0;

const htmlTag = (html) => html.match(/<html[^>]*>/)?.[0] ?? "(none)";

const rows = [];

for (const { url, how } of CASES) {
  const res = await fetch(BASE + url, { redirect: "manual" });
  const html = await res.text();

  rows.push({
    url,
    how,
    status: res.status,
    htmlTag: htmlTag(html),
    dataTheme: /<html[^>]*data-theme/.test(html),
    stylesheets: count(html, 'rel="stylesheet"'),
    uiRendered: renderedMarker(html),
  });
}

const pad = (s, n) => String(s).padEnd(n);
console.log(
  pad("url", 18) +
    pad("how", 26) +
    pad("status", 8) +
    pad("<html>", 36) +
    pad("data-theme", 12) +
    pad("css", 5) +
    "not-found UI in HTML",
);
console.log("-".repeat(114));
for (const r of rows) {
  console.log(
    pad(r.url, 18) +
      pad(r.how, 26) +
      pad(r.status, 8) +
      pad(r.htmlTag, 36) +
      pad(r.dataTheme ? "yes" : "NO", 12) +
      pad(r.stylesheets, 5) +
      (r.uiRendered ? "yes" : "NO"),
  );
}

const failed = rows.filter((r) => !r.uiRendered);

console.log();
if (failed.length === 0) {
  console.log("All 404 responses contain server-rendered not-found UI.");
  process.exit(0);
}

for (const r of failed) {
  console.log(
    `${r.url} (${r.how}) returned ${r.status} with no server-rendered not-found UI.`,
  );
}
console.log(
  `\n${failed.length} of ${rows.length} 404 path(s) served no not-found UI in the initial HTML.`,
);
process.exit(1);
