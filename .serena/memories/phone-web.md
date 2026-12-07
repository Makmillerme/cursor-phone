# Phone web launch

The page died because `start cursor` from bare Termux ran inside `proot-distro login`, backgrounded `next start`, then the login exited and proot killed the session. The log stopped at Ready with no exception.

Fix: bare Termux now runs `proot-distro login ubuntu --detach` with `start cursor web`, which keeps `next start` as the session process. The wake lock stays held. `start cursor stop` still stops it.

Chrome opened a normal tab because `termux-open-url` is `am start -a VIEW`. Chrome's WebappActivity is not exported (SecurityException from uid 10520). A chromeless window appears only after the site is installed to the home screen. The manifest display is standalone and a service worker is registered for that install.