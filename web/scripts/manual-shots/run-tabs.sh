#!/bin/sh
# Takes the six redesigned Measurements tabs one after the other (about 15 minutes): the scripts share the simulator.
cd "$(dirname "$0")"
for s in ${TABS:-m-tab-input-noise m-tab-cmrr m-tab-monitor m-tab-pot m-tab-crosstalk m-tab-output-impedance}; do
  echo "=== $s"
  node $s.mjs 2>&1 | cut -c1-1500
done
echo "=== done"
