#!/bin/sh
set -e
mkdir -p /cluster/data /cluster/fresh

redis-server --port 6390 --dir /cluster/data --logfile /cluster/data/redis-6390.log --repl-diskless-sync-delay 0 --daemonize yes
redis-server --port 6391 --replicaof 127.0.0.1 6390 --dir /cluster/data --logfile /cluster/data/redis-6391.log --daemonize yes
redis-server --port 6392 --replicaof 127.0.0.1 6390 --dir /cluster/data --logfile /cluster/data/redis-6392.log --daemonize yes

echo "replication started: master=6390 replicas=6391,6392"
exec sleep infinity