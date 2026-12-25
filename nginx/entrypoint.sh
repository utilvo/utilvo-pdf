#!/bin/sh
set -eu

mkdir -p /tmp/nginx-conf

if [ "${DISABLE_IPV6:-false}" = "true" ]; then
  printf 'listen 8080;\n' > /tmp/nginx-conf/listen.conf
else
  printf 'listen 8080;\nlisten [::]:8080;\n' > /tmp/nginx-conf/listen.conf
fi

if [ "${DISABLE_INDEXING:-false}" = "true" ]; then
  printf 'add_header X-Robots-Tag "noindex, nofollow" always;\n' > /tmp/nginx-conf/robots.conf
else
  printf '# Indexing allowed unless DISABLE_INDEXING=true\n' > /tmp/nginx-conf/robots.conf
fi

exec "$@"
