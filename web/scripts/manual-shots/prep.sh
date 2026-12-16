#!/bin/sh
# Puts the simulator backend and the demo project into the state every screenshot starts from.
# Run from the shots folder with the backend (:8399) and the dev server (:5173) up.
set -e
API=http://127.0.0.1:8399
put() { curl -s -X PUT -H "content-type: application/json" -d "$2" "$API$1" > /dev/null; }
put /api/config/external-gain '{"leftDb":0,"rightDb":0,"unit":"Db"}'
put /api/config/rail-pins '{"kinds":{}}'
put /api/config/ui-layout '{"sidebarPinned":true}'
node seed.mjs > /dev/null
timeout 170 node ui-a.mjs
