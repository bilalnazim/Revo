#!/bin/sh
# Bring the schema up to date, then serve. The migration is idempotent, so
# running it on every start is safe and means no deploy can forget it.
set -e

node scripts/migrate.mjs
exec node server.js
