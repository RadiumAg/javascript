#!/bin/sh
set -e

redis-server --port 6380 --daemonize yes --dir /tmp
redis-server --port 6381 --replicaof 127.0.0.1 6380 --daemonize yes --dir /tmp
redis-server --port 6382 --replicaof 127.0.0.1 6380 --daemonize yes --dir /tmp

redis-sentinel /cluster/sentinel1.conf --daemonize yes
redis-sentinel /cluster/sentinel2.conf --daemonize yes
redis-sentinel /cluster/sentinel3.conf --daemonize yes

echo "sentinel cluster started: master=6380 replicas=6381,6382 sentinels=26379-26381"
exec sleep infinity