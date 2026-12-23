#!/bin/sh
# Construiește ../app.js. Are nevoie de pachetele npm "firebase" și "esbuild" (NODE_PATH spre ele).
cd "$(dirname "$0")" && npx esbuild app.js --bundle --minify --charset=utf8 --target=es2021 --alias:crm-store=./store-firebase.js --outfile=../app.js
