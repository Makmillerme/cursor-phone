# YouTube and the next Google page

«Сторінка не відкрилась» is the mirror's fetch failure. youtu.be hit ENETUNREACH. Google's homepage loaded, then /search returned an enable-JavaScript page, so the next step never showed results.

Watch, Shorts, and youtu.be URLs now resolve to https://www.youtube-nocookie.com/embed/ID and load in the phone Chrome. That response has no X-Frame-Options and no frame-ancestors. A mirrored watch URL posts cursor-phone-browse so the tab switches to the player.

Google /search and /webhp with q post cursor-phone-search, and the tab shows our result list. /url and /imgres open the destination. Other mirror fetches use an IPv4 undici agent and retry once. The YouTube homepage still redirects to m.youtube.com and returns its HTML.

Refresh the phone.
