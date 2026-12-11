-- 主库初始化：复制账号 + 演示表
-- 仅本机实验环境使用，不用于任何真实环境

CREATE USER IF NOT EXISTS 'repl'@'%' IDENTIFIED WITH caching_sha2_password BY 'replpass';
GRANT REPLICATION SLAVE ON *.* TO 'repl'@'%';
FLUSH PRIVILEGES;

CREATE DATABASE IF NOT EXISTS app_db DEFAULT CHARACTER SET utf8mb4;

USE app_db;

CREATE TABLE IF NOT EXISTS demo_item (
  id          BIGINT PRIMARY KEY AUTO_INCREMENT,
  name        VARCHAR(128) NOT NULL,
  created_at  DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE = InnoDB;

INSERT INTO demo_item (name) VALUES ('master-only-row');
