#!/bin/sh
# Installs this setup for the current user:
#   - links chrome/ and user.js into the default Firefox profile
#   - autoconfig/install.sh (loads chrome/userChrome.js; asks for sudo)
#   - launcher/install.sh (only on machines with an NVIDIA card)
# Anything already in the profile's place is kept as <name>.bak-<date>.
# Safe to run again.
set -e
here=$(dirname "$(readlink -f "$0")")

# Everything here (autoconfig, launcher) expects Arch's Firefox in /usr/lib/firefox.
if [ ! -x /usr/lib/firefox/firefox ]; then
  echo "Firefox is not installed (no /usr/lib/firefox/firefox). Install it first." >&2
  exit 1
fi

# Profiles live in ~/.config/mozilla/firefox on recent Firefox, ~/.mozilla/firefox before.
for root in "$HOME/.config/mozilla/firefox" "$HOME/.mozilla/firefox"; do
  [ -f "$root/profiles.ini" ] && break
  root=
done
if [ -z "$root" ]; then
  echo "No Firefox profile yet. Start Firefox once, quit it, and run this again." >&2
  exit 1
fi

# The profile this install starts with (installs.ini), else the one marked Default=1.
profile=$(sed -n 's/^Default=//p' "$root/installs.ini" 2>/dev/null | head -n1)
if [ -z "$profile" ]; then
  profile=$(awk -F= '/^\[/ { path = "" } /^Path=/ { path = $2 } /^Default=1/ { d = 1 }
    d && path { print path; exit }' "$root/profiles.ini")
fi
case "$profile" in
  /*) ;;
  ?*) profile="$root/$profile" ;;
esac
if [ ! -d "$profile" ]; then
  echo "Couldn't find the default Firefox profile in $root." >&2
  exit 1
fi
echo "Profile: $profile"

link() {
  target="$profile/$1"
  if [ -L "$target" ] && [ "$(readlink -f "$target")" = "$here/$1" ]; then
    return
  fi
  if [ -e "$target" ] || [ -L "$target" ]; then
    mv "$target" "$target.bak-$(date +%Y%m%d-%H%M%S)"
    echo "Moved the old $1 aside to $1.bak-*"
  fi
  ln -s "$here/$1" "$target"
}
link chrome
link user.js

sudo "$here/autoconfig/install.sh"

# The launcher forces the NVIDIA card when plugged in; without one it would break rendering.
if [ -d /proc/driver/nvidia ]; then
  "$here/launcher/install.sh"
else
  echo "No NVIDIA card: skipped the launcher. Restart Firefox."
fi
