#!/bin/sh
# Makes every way of starting Firefox use launcher/firefox: `firefox` in a
# terminal (~/.local/bin comes first in PATH), app launchers and links opened
# from other apps (a copy of Firefox's .desktop file that overrides the
# system one). No root needed. To undo, delete both files.
set -e
here=$(dirname "$(readlink -f "$0")")
mkdir -p "$HOME/.local/bin" "$HOME/.local/share/applications"
ln -sf "$here/firefox" "$HOME/.local/bin/firefox"
sed "s|^Exec=/usr/lib/firefox/firefox|Exec=$HOME/.local/bin/firefox|" \
  /usr/share/applications/firefox.desktop > "$HOME/.local/share/applications/firefox.desktop"
update-desktop-database "$HOME/.local/share/applications" 2>/dev/null || true
echo "Installed. Quit Firefox (Ctrl+Q) and start it again."
