#!/usr/bin/env bash
# 启动一主一从，并在从库上建立 GTID 自动定位复制
set -euo pipefail
cd "$(dirname "$0")"

REPL_USER=repl
REPL_PASS=replpass
ROOT_PASS=rootpass
SOURCE_HOST=mysql-master

wait_healthy() {
  local name="$1"
  for _ in $(seq 1 90); do
    local state
    state="$(docker inspect -f '{{.State.Health.Status}}' "$name" 2>/dev/null || echo starting)"
    if [ "$state" = "healthy" ]; then
      echo "$name healthy"
      return 0
    fi
    sleep 2
  done
  echo "$name 启动超时" >&2
  return 1
}

echo "==> 启动容器"
docker compose up -d

echo "==> 等待主从就绪"
wait_healthy mysql-master
wait_healthy mysql-slave

echo "==> 在从库配置复制（GTID 自动定位）"
# 必须带 -i，否则 docker exec 不转发 stdin，heredoc 里的 SQL 不会送进 mysql
docker exec -i mysql-slave mysql -uroot -p"$ROOT_PASS" <<SQL
STOP REPLICA;
RESET REPLICA ALL;
CHANGE REPLICATION SOURCE TO
  SOURCE_HOST = '$SOURCE_HOST',
  SOURCE_PORT = 3306,
  SOURCE_USER = '$REPL_USER',
  SOURCE_PASSWORD = '$REPL_PASS',
  SOURCE_AUTO_POSITION = 1,
  GET_SOURCE_PUBLIC_KEY = 1;
START REPLICA;
SQL

echo "==> 开启从库只读（运行时设置，避免影响镜像初始化）"
docker exec mysql-slave mysql -uroot -p"$ROOT_PASS" -e \
  "SET GLOBAL read_only = ON; SET GLOBAL super_read_only = ON;"

echo "==> 等待复制线程启动"
for _ in $(seq 1 30); do
  status="$(docker exec mysql-slave mysql -uroot -p"$ROOT_PASS" -N -e \
    "SELECT VARIABLE_VALUE FROM performance_schema.replication_connection_status WHERE CHANNEL_NAME='' LIMIT 1;" 2>/dev/null || echo)"
  if [ -n "$status" ]; then
    echo "connection_status=$status"
    break
  fi
  sleep 1
done

echo
echo "==> 复制状态"
docker exec mysql-slave mysql -uroot -p"$ROOT_PASS" -e "SHOW REPLICA STATUS\G" |
  grep -E "Replica_IO_Running|Replica_SQL_Running|Seconds_Behind_Source|Last_IO_Error|Last_SQL_Error|Source_Host|Auto_Position" || true

echo
echo "完成。接下来可执行 ./verify.sh 做同步验证"
