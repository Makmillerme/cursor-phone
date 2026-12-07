# Android Download access

This Ubuntu proot does not see `/storage`, `/sdcard`, or Download. Termux must run `termux-setup-storage` from bare Termux and accept the Android permission. `proot-distro` then binds `/storage/emulated/0` to `/sdcard` on the next `proot-distro login ubuntu`. An already open session does not gain the mount. Download is then `/sdcard/Download`. The phone file sheet still only lists `/root`.
