# Browser search, back, and pull to refresh

DuckDuckGo's own HTML page was shown inside the frame and often answered with a captcha, so the address bar looked broken. Search no longer loads that page. `GET /api/search?q=` reads DuckDuckGo Lite, then the HTML endpoint, and returns up to 10 `{title,url}` rows. The browser tab renders that list itself.

A word in the address bar runs that search. A URL opens through `/api/frame`. Each tab keeps a visit stack. The back button walks it. Pulling down from the top reloads the search or the open page. Links in a framed page post `cursor-phone-browse` to the parent, so they join the same stack.

Shadcn has no browser block. Third-party Web Preview is an iframe chrome and does not remove captchas or run sites that need JavaScript. This environment has no Chromium, so the frame still shows fetched HTML only.

Refresh the phone. Pid is in `/root/.cursor-phone/web.pid`.
