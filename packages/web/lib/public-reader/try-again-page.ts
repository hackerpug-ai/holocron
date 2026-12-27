export const TRY_AGAIN_COPY = {
  title: "Try again shortly",
  heading: "This page can't be opened right now.",
  text: "This is a temporary problem. Please try again shortly.",
  action: "Try again",
  // Resolve against the current address without embedding it in the page.
  href: "",
} as const;

// A standalone response keeps the router payload and request URL out of the HTML.
export const TRY_AGAIN_PAGE = `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="initial-scale=1">
  <title>${TRY_AGAIN_COPY.title}</title>
  <style>
    :root { color-scheme: light dark; font: 1rem/1.5 system-ui, sans-serif; }
    body { margin: 0; display: grid; min-height: 100svh; place-items: center; }
    main { max-width: 27rem; padding: 1.5rem; }
    h1 { margin: 0; font-size: clamp(1.5rem, 4vw, 2rem); line-height: 1.2; text-wrap: balance; }
    p { margin: 1rem 0 .5rem; text-wrap: pretty; }
    a { display: inline-block; padding: .75rem 0; font-weight: bold; text-underline-offset: .2em; }
  </style>
</head>
<body>
  <main>
    <h1>${TRY_AGAIN_COPY.heading}</h1>
    <p>${TRY_AGAIN_COPY.text}</p>
    <a data-testid="public-retry-link" href="${TRY_AGAIN_COPY.href}">${TRY_AGAIN_COPY.action}</a>
  </main>
</body>
</html>`;
