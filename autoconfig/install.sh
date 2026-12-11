#!/bin/sh
# Copies the autoconfig loader into the Firefox install. Needs root.
# Re-run if a Firefox update ever removes these files.
set -e
here=$(dirname "$(readlink -f "$0")")
install -Dm644 "$here/autoconfig.js" /usr/lib/firefox/defaults/pref/autoconfig.js
install -Dm644 "$here/mozilla.cfg" /usr/lib/firefox/mozilla.cfg
echo "Installed. Restart Firefox."
