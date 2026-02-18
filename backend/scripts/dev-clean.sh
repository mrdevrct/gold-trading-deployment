#!/usr/bin/env sh
npx nodemon src/app.js 2>&1 | awk '$0 !~ /\[nodemon\]/ { print; fflush(); }'
