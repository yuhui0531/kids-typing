# 系统管理后台

## 本地验收

在 worktree 根目录使用 Node 24。浏览器地址为 `http://localhost:5174/admin/`。

```sh
# 使用 Node 24（见 .nvmrc）
export DATA_DIR="$(mktemp -d)"
node scripts/seed.mjs "$DATA_DIR/kids-typing.db" 50 5000
ADMIN_USER=root ADMIN_INITIAL_PASSWORD=initial-pass-1 npm run server
```

开发入口通过 Vite 将 `/api` 转发到本机 8787 端口，保留浏览器的 Host，服务端按同源规则校验写请求。

另开终端运行 `npm run dev:admin`。在全新的临时库上，`ADMIN_E2E=1 npx playwright test -c admin/playwright.config.ts` 会执行首次改密，创建家庭并验证禁用、启用、重置和删除，截图写到 Playwright 测试输出目录。下次从新的临时库开始。

## 修复分支在 50 万条记录下的测量

以下为 family-admin 合并前的基准。正式站家庭账户使用 /api/sync。

本机 macOS arm64、Node 24.22.0、SQLite WAL。基础样本包含 5,000 个家庭、14,997 个成员和 500,000 条记录，另建临时家庭作同步探针。生产构建使用回环 HTTP，每次新建连接。在近 7 天概览发出 15 ms 后，并发运行练习端使用的旧码 GET→PUT 和家庭 API 的一次有效加练上传。

| 操作 | 修复前中位数（5 次） | 独立工作线程中位数（5 次） | 工作线程及覆盖索引中位数（12 次） | 最终 p95（12 次） |
| --- | ---: | ---: | ---: | ---: |
| 近 7 天概览 | 4,323.4 ms | 1,767.9 ms | 550.9 ms | 689.0 ms |
| `/v1/data` GET→PUT | 4,310.1 ms | 4.1 ms | 3.7 ms | 5.0 ms |
| `/api/sync` | 4,307.6 ms | 1.9 ms | 1.7 ms | 2.3 ms |

同一旧库的两个副本分别保留原索引和升级覆盖索引，交替发送相同有效记录。80 次单条写入的中位数均为 0.9 ms，p95 从 1.4 ms 变为 1.5 ms。120 次每批 50 条的写入中位数均为 3.7 ms，p95 从 4.5 ms 变为 4.4 ms。普通记录目录只请求总数和当前页，50 万条时 3 次中位数从 476.4 ms 降至 6.5 ms；调用方省略 `summary=0` 时仍可取得汇总。

首次启动时，数据库在一个事务内以成员查询的覆盖索引替换旧成员时间索引。50 万条样本升级约 1.51 秒，数据库净增约 12.1 MiB，完整性检查通过，再次打开耗时约 1 ms。概览使用默认 SQLite 页缓存；本机并发实测仍高于 500 ms 目标。单独把读连接页缓存提高到 32 MiB 虽能将直接查询降至 435–454 ms，该独立评测进程的峰值 RSS 升至约 274 MiB。目标容器的 CPU、磁盘与内存限额需另行验收。
