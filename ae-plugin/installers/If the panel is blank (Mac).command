#!/bin/bash
# Some Adobe app versions reject panels that aren't from Adobe Exchange and
# show them blank. This turns on the setting that lets them load.
for v in 9 10 11 12 13; do defaults write "com.adobe.CSXS.$v" PlayerDebugMode 1; done
echo "Done. Restart After Effects or Premiere Pro."
read -n 1 -s -r -p "Press any key to close."
