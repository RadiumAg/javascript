# MySQL 主从同步（GTID 一主一从）

本机实验环境，Docker Compose 起两个 MySQL 容器：主库 `mysql-master`、从库 `mysql-slave`，
使用 GTID 自动定位的异步复制。

> 实际镜像是 `mysql:8` → **MySQL 8.4.13**（本机已缓存）。Docker Hub 直连在这台机器上不通，
> 所以复用本地镜像，没有额外拉取。8.4 与 8.0 在这套配置上的差异见文末「踩坑记录」。


## 端口

| 角色 | 容器 | 宿主端口 | 容器端口 |
| --- | --- | --- | --- |
| 主库 | mysql-master | 33060 | 3306 |
| 从库 | mysql-slave | 33061 | 3306 |

> 本机 3306 已被一个独立的 `mysql` 容器占用，所以这里避开，改用 33060 / 33061。

连接：

```bash
mysql -h127.0.0.1 -P33060 -uroot -prootpass app_db   # 主
mysql -h127.0.0.1 -P33061 -uroot -prootpass app_db   # 从
```

## 使用

```bash
./setup-replication.sh   # 启动容器 + 配置复制 + 启动 replica 线程
./verify.sh              # 写入主库 -> 从库读到 -> 从库拒绝写入 -> GTID/延迟
docker compose stop      # 停止但保留数据
docker compose down -v   # 彻底清理（连数据卷一起删）
```

账号（仅本机实验，勿用于真实环境）：root 密码 `rootpass`，复制账号 `repl` / `replpass`。

## 目录

```
docker-compose.yml        两个服务、健康检查、数据卷
conf/master.cnf           server-id=1，开 binlog + GTID
conf/slave.cnf            server-id=2，开 GTID + read_only/super_read_only
init/master-init.sql      建复制账号、演示库表（仅首次初始化执行）
setup-replication.sh      编排启动与 CHANGE REPLICATION SOURCE
verify.sh                 同步验证
```

## 关键配置说明

- **`server-id` 必须唯一**：主 1、从 2，否则复制直接报错。
- **`gtid_mode=ON` + `enforce_gtid_consistency=ON`**：事务带全局唯一编号，从库靠
  `SOURCE_AUTO_POSITION=1` 定位，不再手工记 binlog 文件名和位点，切换/重建更省事。
- **`log_replica_updates=ON`**：从库也写自己的 binlog，便于后续做级联复制或反向提升。
- **`super_read_only=ON`**：从库连有 SUPER 权限的账号也不能改数据，防止误写导致主从不一致；
  复制线程不受影响。
- **`GET_SOURCE_PUBLIC_KEY=1`**：MySQL 8.0 默认 `caching_sha2_password`，复制握手需要拿主库 RSA
  公钥来安全传密码，不加这个常见报 `Authentication requires secure connection`。

## 常用排查

```bash
# 复制线程状态与错误
docker exec mysql-slave mysql -uroot -p'rootpass' -e "SHOW REPLICA STATUS\G"

# 主库 binlog 与 GTID
docker exec mysql-master mysql -uroot -p'rootpass' -e "SHOW MASTER STATUS\G"
docker exec mysql-master mysql -uroot -p'rootpass' -e "SELECT @@GLOBAL.gtid_executed;"

# 看日志
docker logs -f mysql-slave
```

`SHOW REPLICA STATUS` 主要看四个字段：`Replica_IO_Running`、`Replica_SQL_Running`
（都应为 `Yes`）、`Seconds_Behind_Source`（延迟）、`Last_IO_Error` / `Last_SQL_Error`。

## 注意

- `init/master-init.sql` 只在数据卷为空时执行；改了它要 `docker compose down -v` 重来。
- 这是**异步复制**，主库提交成功不代表从库已同步，`verify.sh` 里的轮询就是在容忍这个延迟。
- 想做半同步（`rpl_semi_sync_*`）或 MGR 多主，是另一套实践，可另开目录。
