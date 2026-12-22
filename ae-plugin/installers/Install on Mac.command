#!/bin/bash
# Caption Studio Pro: installs the panel for After Effects and Premiere Pro.
# Double-click this file. If macOS says it can't be opened, right-click it
# and choose Open.
set -e
cd "$(dirname "$0")"
DEST="$HOME/Library/Application Support/Adobe/CEP/extensions/caption-studio-pro"
echo "Installing Caption Studio Pro to:"
echo "  $DEST"
rm -rf "$DEST"
mkdir -p "$(dirname "$DEST")"
cp -R "caption-studio-pro" "$DEST"
# Allow unsigned panels (needed for panels not installed from Adobe Exchange).
for v in 9 10 11 12 13; do defaults write "com.adobe.CSXS.$v" PlayerDebugMode 1; done
echo ""
echo "Done. Restart After Effects or Premiere Pro, then open"
echo "Window > Extensions > Caption Studio Pro."
read -n 1 -s -r -p "Press any key to close."
