#!/bin/sh
set -e
mkdir -p /cluster/data

for port in 7001 7002 7003 7004 7005 7006; do
  redis-server --port "$port" \
    --cluster-enabled yes \
    --cluster-config-file /cluster/data/nodes-$port.conf \
    --cluster-node-timeout 5000 \
    --dir /cluster/data \
    --daemonize yes
done
sleep 1

# 首次启动才建集群；容器重启时 nodes-*.conf 已含拓扑，节点会自动恢复
if ! redis-cli -p 7001 cluster info | grep -q cluster_state:ok; then
  redis-cli --cluster create \
    127.0.0.1:7001 127.0.0.1:7002 127.0.0.1:7003 \
    127.0.0.1:7004 127.0.0.1:7005 127.0.0.1:7006 \
    --cluster-replicas 1 --cluster-yes
fi

echo "redis cluster started: 7001-7006"
exec sleep infinity