-- shard-0：库 order_db_0，表 t_order_0 ~ t_order_3
CREATE DATABASE IF NOT EXISTS order_db_0 DEFAULT CHARSET utf8mb4;
USE order_db_0;

CREATE TABLE t_order_0 (
  id         BIGINT PRIMARY KEY COMMENT '全局ID（低位含分片信息）',
  user_id    BIGINT NOT NULL COMMENT '分库键：user_id % 2',
  order_no   VARCHAR(64) NOT NULL,
  amount     DECIMAL(10,2) NOT NULL,
  status     VARCHAR(16) NOT NULL DEFAULT 'NEW',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  KEY idx_user (user_id)
) ENGINE=InnoDB;

CREATE TABLE t_order_1 LIKE t_order_0;
CREATE TABLE t_order_2 LIKE t_order_0;
CREATE TABLE t_order_3 LIKE t_order_0;
