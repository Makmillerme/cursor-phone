# Browser assets

Sites looked unstyled because the framed document lived on our origin, so the phone blocked the site's scripts, CSS, images, SVG, and video.

`GET /api/embed` reads X-Frame-Options and CSP frame-ancestors. When embedding is allowed, the iframe loads the real URL in the phone Chrome with scripts, forms, and media enabled. When it is blocked, `/api/frame/https/<host>/<path>` mirrors the site. Relative assets follow that path. Root-relative and absolute URLs in HTML, CSS, and SVG are rewritten to the mirror, CSP meta is removed, and a bootstrap proxies fetch, XHR, and src/href. Video Range is forwarded.

Checked: Hacker News CSS, SVG, and script; video 206; GitHub stylesheet and WebP. example.com embeds directly. GitHub and Hacker News do not. No Chromium in this proot. Refresh the phone.
