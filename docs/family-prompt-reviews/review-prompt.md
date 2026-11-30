你是独立审查人。仓库：/Users/ronny/VscodeProjects/kids-typing（儿童打字练习 PWA：Svelte 5 + IndexedDB，可选云同步服务 server/sync.mjs）。

审查对象：docs/family-prompt.md —— 这是一份要交给编码 AI 执行的开发提示词，目标是新增家庭账户、成员管理、练习统计、系统管理后台。

请先读 docs/family-prompt.md，再对照真实代码核实它的每一条"现状"陈述和技术建议，至少读：docs/design.md（2.1、3.4、3.5、3.5.1 节）、docs/dev-prompt.md、src/store/db.ts、src/store/repo.ts、src/store/sync.ts、server/sync.mjs、server/deploy.sh、server/Caddyfile、src/engine/stats.ts、src/ui/state.svelte.ts、src/ui/pages/Profiles.svelte、src/ui/pages/Parent.svelte、src/ui/pages/Progress.svelte、vite.config.ts、.github/workflows/deploy.yml。

只读，不要修改任何文件。

重点检查：
1. 事实错误：提示词对现有代码的描述是否准确（字段、函数名、行为、版本号、部署方式）。
2. 技术可行性：node:sqlite、同源部署、Cookie/CSRF、离线增量上传、stats.ts 前后端共用、PWA/Service Worker 与 /api 和 /admin 的冲突、IP 证书与域名等。
3. 业务逻辑与口径：指标定义是否自洽、能否实现、Dashboard 与详情一致性、删除策略对累计指标的影响、30 天压缩对历史统计的影响、时区。
4. 权限边界与安全：越权、会话、PIN 暴力破解、管理员初始化、禁用即时生效、审计、儿童隐私。
5. 迁移：本机数据、同步码数据、换网址、幂等、成员 id 冲突、多设备同时在线。
6. 遗漏或矛盾：提示词内部前后矛盾，或执行者会卡住/误解的地方；过度设计（可删的内容）。
7. 可执行性：作为给 AI 的提示词，阶段、⏸ 停点、验收标准是否清楚可验证。

输出（中文，Markdown）：
- 按严重度排序的问题列表：[严重/重要/建议] 标题 —— 位置（提示词章节 + 相关代码 file:line）—— 问题 —— 具体修改建议（最好给出可直接替换的文字）。
- 最多 25 条，只写你核实过的；不确定的标注"未核实"。
- 不要复述提示词内容，不要写总体评价套话。
