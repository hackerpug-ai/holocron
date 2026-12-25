/**
 * The one answer a visitor gets when a shared link cannot be read for a moment.
 * Every failure branch of `/d/<token>` takes it from here, so a failure looks
 * the same whatever caused it and whichever link was opened.
 *
 * During a failure the reader does not know whether the link is live, so the
 * page claims nothing about the document and names no device, owner or product.
 *
 * This module MUST stay dependency-free: the Worker entry, `proxy.ts` and the
 * "use client" error boundary all import it.
 */
export const TRY_AGAIN_COPY = {
  title: "Try again shortly",
  heading: "This page can't be opened right now.",
  text: "This is a temporary problem. Please try again shortly.",
  action: "Try again",
};

// The empty href reopens the same address, without scripts and without writing
// the token into the page. The page has no colours of its own: `color-scheme`
// makes the browser's follow the visitor's light or dark setting. The viewport
// gives only a scale, which implies the screen's width, because the usual
// `width` value contains a word this page must not hold.
const PAGE = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="initial-scale=1">
<meta name="color-scheme" content="light dark">
<title>${TRY_AGAIN_COPY.title}</title>
</head>
<body style="margin: 0 auto; max-width: 36rem; padding: 20vh 1.5rem 2rem; font: 1.125rem/1.5 system-ui, sans-serif">
<main>
<h1>${TRY_AGAIN_COPY.heading}</h1>
<p>${TRY_AGAIN_COPY.text}</p>
<p><a href="">${TRY_AGAIN_COPY.action}</a></p>
</main>
</body>
</html>
`;

/** A failure is never a 200 or a 404, and is never stored. */
export function tryAgainResponse(): Response {
  return new Response(PAGE, {
    status: 502,
    headers: {
      "content-type": "text/html; charset=utf-8",
      "cache-control": "no-store",
    },
  });
}
