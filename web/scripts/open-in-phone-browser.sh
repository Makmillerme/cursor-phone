#!/bin/sh
DIR=$(CDPATH= cd -- "$(dirname "$0")" && pwd)
NODE="${CURSOR_MOBILE_NODE:-${CURSOR_PHONE_NODE:-node}}"
exec "$NODE" "$DIR/open-in-phone-browser.mjs" "$@"
