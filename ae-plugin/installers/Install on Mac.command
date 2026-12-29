#!/bin/bash
# Caption Studio Pro: installs the panel for After Effects and Premiere Pro.
# Unzip the whole download, then double-click this file. If macOS blocks it,
# open System Settings > Privacy & Security and click Open Anyway (macOS 14 or
# older: right-click this file and choose Open).
cd "$(dirname "$0")" || exit 1
CEP="$HOME/Library/Application Support/Adobe/CEP"
DEST="$CEP/extensions/caption-studio-pro"
# The new copy is finished here before it replaces the old one. It is outside
# "extensions", so Adobe apps never see two panels.
NEW="$CEP/caption-studio-pro-new"

not_installed() {
  rm -rf "$NEW"
  echo ""
  echo "NOT INSTALLED: $1"
  echo "$2"
  echo ""
  if [ -f "$DEST/CSXS/manifest.xml" ]; then echo "The version you already had is still installed."; fi
  read -n 1 -s -r -p "Press any key to close."
  exit 1
}

if [ ! -f "caption-studio-pro/CSXS/manifest.xml" ]; then
  not_installed "the plugin files are not next to this installer." \
    "Unzip the whole download, keep its files together, and run the installer in that folder."
fi

echo "Installing Caption Studio Pro to:"
echo "  $DEST"
rm -rf "$NEW"
mkdir -p "$CEP/extensions"
cp -R "caption-studio-pro" "$NEW" ||
  not_installed "the files could not be copied. The disk may be full." "Free some space, then run this installer again."
xattr -dr com.apple.quarantine "$NEW" 2>/dev/null
{ rm -rf "$DEST" && mv "$NEW" "$DEST"; } ||
  not_installed "the old version could not be replaced." "Delete the folder shown above, then run this installer again."

if [ -f "$DEST/META-INF/signatures.xml" ]; then
  echo "This copy is signed, so no other setup is needed."
else
  # Unsigned build: let Adobe apps load panels that aren't signed.
  for v in 9 10 11 12 13; do defaults write "com.adobe.CSXS.$v" PlayerDebugMode 1; done
fi
echo ""
echo "Done. Restart After Effects or Premiere Pro, then open"
echo "Window > Extensions > Caption Studio Pro."
read -n 1 -s -r -p "Press any key to close."
exit 0
