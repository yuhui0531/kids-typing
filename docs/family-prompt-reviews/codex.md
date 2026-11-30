1. **[严重] 同一台平板换家庭后，可能把上一家的儿童数据展示或上传给下一家**（§0、§1.3–1.4、§2、§6，第 8、19–20、29、84 行）  
   “全部按 `profileId` 区分”有误。`profiles` 用 `id`，`sessions` 用本机自增主键，`meta` 是全库共享的，启动时还会读取全部档案。**建议改为**“本机模式和每个已登录家庭分别保存档案、快照、待上传记录及上次选中的成员。退出或切换家庭时立即清空内存视图，取消旧请求；未上传记录绑定原家庭，仅在该家庭重新认证后续传。迁移提示只列尚未归属家庭的本机档案。”验收增加同一浏览器 A 离线练习、退出、B 登录的流程。[src/store/db.ts:85](/Users/ronny/VscodeProjects/kids-typing/src/store/db.ts:85) · [src/ui/state.svelte.ts:80](/Users/ronny/VscodeProjects/kids-typing/src/ui/state.svelte.ts:80) · [src/store/repo.ts:218](/Users/ronny/VscodeProjects/kids-typing/src/store/repo.ts:218)

2. **[严重] 忘记密码的人工重置缺少归属证明，旧设备也可能继续使用**（§2、§5.1、§5.3、§8.8，第 26–28、49–51、74、109 行）  
   家庭名和账号不足以确认申请人身份。“只显示一次”也没有规定临时密码何时失效，文中只有禁用操作明确撤销全部会话。**建议补入**“方案阶段确定可验证的找回凭据，例如注册时交给家长的恢复码。核验成功后，重置操作原子撤销旧会话，发放短时、单次使用的临时凭据。家庭重置和管理员首次登录都只允许改密、退出；改密成功后轮换会话。”增加旧平板、临时凭据第二次使用、服务重启三个验收点。[server/sync.mjs:129](/Users/ronny/VscodeProjects/kids-typing/server/sync.mjs:129) · [server/deploy.sh:16](/Users/ronny/VscodeProjects/kids-typing/server/deploy.sh:16)

3. **[严重] 家长 PIN 只描述了页面门槛，复用现有入口会留下管理权限缺口**（§3、§6、§7，第 33–37、84–85、91 行）  
   选人页目前可以直接新增档案，删除在家长区，首次打开家长区的人可以设置 PIN；`unlocked` 只是页面变量。提示词还漏列了编辑昵称、头像、导入和导出。**建议改为**“注册或验证家庭密码后设置、重置家庭 PIN。服务端把 PIN 验证结果绑定当前会话并设短时有效期，独立校验成员管理、家长设置、导入和导出。第一个成员也走同一规则。孩子可免 PIN 选人、练习和切换音效。”验收直接调用接口，并验证跨设备累积输错 5 次后仍然锁定。[src/ui/pages/Profiles.svelte:60](/Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Profiles.svelte:60) · [src/ui/pages/Parent.svelte:87](/Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Parent.svelte:87) · [src/ui/pages/Lesson.svelte:285](/Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Lesson.svelte:285)

4. **[严重] “一次性导入同步码”和“保留旧服务”缺少切换规则**（§1.4、§6，第 20、85–87 行）  
   旧码是读写整份家庭数据的 Bearer 凭据。导入期间旧设备仍能提交新 `rev`；两个家庭也可能同时认领同一码。**建议补入**“按同步码摘要唯一认领，原子记录目标家庭和最终导入版本。认领与旧写入串行化；成功后关闭该码的旧读写，未认领的码继续服务。原家庭重试返回原结果，其他家庭不能认领。旧设备尚未上传的练习可通过已认证的本机迁移补入。”验收覆盖认领时恰有旧设备写入。[server/sync.mjs:49](/Users/ronny/VscodeProjects/kids-typing/server/sync.mjs:49) · [server/sync.mjs:129](/Users/ronny/VscodeProjects/kids-typing/server/sync.mjs:129) · [server/sync.mjs:147](/Users/ronny/VscodeProjects/kids-typing/server/sync.mjs:147)

5. **[严重] 换网址直接复用“导入备份”会清空新站已有数据**（§3、§6，第 37、84–86 行）  
   `importAll()` 会先清空四张业务表。备份不含删除墓碑，恢复已删档案还会生成新 UUID。同一份数据从备份、同步码和另一设备分别进入时，仅要求“幂等”无法决定哪些成员相同。**建议改为**“迁移使用独立的合并导入流程，预览并选择成员，保留目标已有记录。持久化旧成员到家庭成员的映射，重写关联外键，本机自增 session id 不作为云端身份。来源重叠要去重，身份冲突由家长确认；超过 8 人先选择，失败整批回滚。”[src/store/repo.ts:142](/Users/ronny/VscodeProjects/kids-typing/src/store/repo.ts:142) · [src/store/repo.ts:160](/Users/ronny/VscodeProjects/kids-typing/src/store/repo.ts:160) · [src/store/sync.ts:275](/Users/ronny/VscodeProjects/kids-typing/src/store/sync.ts:275)

6. **[严重] “结算后上传新记录”会漏掉中途退出，也可能把练习记给切换后的成员**（§1.4、§3、§8.3、§8.10，第 20、35、104、111 行）  
   暂停、隐藏、退出会反复覆盖同一条练习；保存时从可变的 `this.profile.id` 取归属。旧四元组也无法区分两台设备上同一成员同毫秒开始的同一课。**建议改为**“开练时固定家庭、成员和客户端练习 UUID。每次允许写入时，将练习版本与上传任务写进同一 IndexedDB 事务；服务端只接受更新版本，确认后再清队列。切换成员前等待原成员保存完成。旧四元组仅用于历史迁移。”验收覆盖暂停后关页、响应丢失后重传、旧版本晚到和练习中切人。[src/ui/pages/Lesson.svelte:131](/Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Lesson.svelte:131) · [src/ui/state.svelte.ts:265](/Users/ronny/VscodeProjects/kids-typing/src/ui/state.svelte.ts:265) · [src/store/sync.ts:42](/Users/ronny/VscodeProjects/kids-typing/src/store/sync.ts:42)

7. **[严重] 沿用旧合并规则会丢掉两台设备各自新增的练习量**（§1.4、§4、§8.10，第 20、41–44、111 行）  
   `progress.attempts` 取最大值，`keyStats` 整行取 `n` 较大者。我用现有 `merge()` 复核，两台设备从相同基线分别练一次，两条 session 都保留，`attempts` 仍是 2、单键 `n` 仍是 11，正确累计应分别是 3、12。逐键 EMA 还依赖观测顺序。**建议补入**“旧规则只用于导入历史快照；新练习按唯一记录提交可去重的增量，明确尝试次数、连续失败和逐键 EMA 的更新顺序。设备还要能拉取其他设备的进度、成员设置、游戏成绩、勋章和删除结果。”[src/store/sync.ts:44](/Users/ronny/VscodeProjects/kids-typing/src/store/sync.ts:44) · [src/store/sync.ts:150](/Users/ronny/VscodeProjects/kids-typing/src/store/sync.ts:150) · [src/engine/adaptive.ts:19](/Users/ronny/VscodeProjects/kids-typing/src/engine/adaptive.ts:19)

8. **[严重] “硬删除后只留审计”与自动导出、快照及离线设备冲突**（§1.5、§5.3、§6，第 21、77、84–87 行）  
   当前删除前会自动下载**全家**备份，IndexedDB 另留三份快照，服务器备份保留 14 天。只删业务表也挡不住旧设备重传。**建议补入**“在线事务内删除成员及关联数据，同时留下不含昵称的删除标识和审计事件。旧设备联网后清理缓存与队列，迟到写入不能重建成员。家庭模式取消删除前自动导出全家数据。说明历史备份的保留期限、恢复后重放删除的办法，以及已下载文件的边界。”[src/ui/pages/Parent.svelte:179](/Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Parent.svelte:179) · [src/store/repo.ts:53](/Users/ronny/VscodeProjects/kids-typing/src/store/repo.ts:53) · [src/store/repo.ts:218](/Users/ronny/VscodeProjects/kids-typing/src/store/repo.ts:218) · [server/deploy.sh:23](/Users/ronny/VscodeProjects/kids-typing/server/deploy.sh:23)

9. **[重要] 租户校验没有覆盖批量内容，旧校验器也不足以保护 SQL 指标**（§4、§6、§7、§8.4，第 41、84–85、91、105 行）  
   旧服务只粗验 `data.app`；`validateExport()` 对 session 主要检查档案引用和 `startedAt`，未逐项校验类型、时长、分数等字段。路径属于 A 不代表请求体内每行都属于 A。**建议改为**“家庭业务接口从会话取家庭，逐行验证成员归属、枚举、有限数值、上下界和引用完整性。普通练习上传只允许写练习字段。列表、汇总、导出也要隔离。未认证、角色错误、跨家庭对象分别约定 401、403、404；公开登录和系统管理接口单列。”[server/sync.mjs:143](/Users/ronny/VscodeProjects/kids-typing/server/sync.mjs:143) · [src/store/repo.ts:269](/Users/ronny/VscodeProjects/kids-typing/src/store/repo.ts:269) · [src/store/db.ts:41](/Users/ronny/VscodeProjects/kids-typing/src/store/db.ts:41)

10. **[重要] 现有 CORS 和限流不能直接移作 Cookie 登录防护**（§0、§5.1、§7，第 11、50、93–95 行）  
    旧服务对普通请求按来源决定是否返回 CORS 响应头。它没有为新写接口验证来源；既有“每天新建 5 个”限制的是首次写同步文件，同样没有家庭注册接口。**建议补入**“新站明确可信 HTTPS Origin，所有改变状态的浏览器接口统一防 CSRF，含登录、退出和重置；明确缺失或 `null` Origin 的处理。家庭与管理员使用不同会话。登录分别限制账号和 IP，家庭 PIN 按家庭累计；只信任受控反代传递的客户端 IP。旧 `/v1` 兼容策略单列。”[server/sync.mjs:35](/Users/ronny/VscodeProjects/kids-typing/server/sync.mjs:35) · [server/sync.mjs:98](/Users/ronny/VscodeProjects/kids-typing/server/sync.mjs:98) · [server/sync.mjs:150](/Users/ronny/VscodeProjects/kids-typing/server/sync.mjs:150) · [OWASP CSRF 指南](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)

11. **[重要] 同源部署缺少可执行的产物和路由安排**（§1.2、§5.3、§6、§9，第 18、80、86、121 行）  
    现有脚本只复制 `sync.mjs`、`Caddyfile`，Caddy 把所有请求反代给 Node。Pages 工作流按仓库子路径构建，推送 `main` 会自动发布，直接沿用会覆盖旧站迁移入口。**建议补入**“分别构建并验证旧 Pages 导出页、新孩子端和 `/admin/`；为各产物指定 `base`、挂载目录和刷新回退，明确 `/api/*` 与旧 `/v1/*` 的路由。新站选定固定 HTTPS origin；有效公网 IP 证书即可同源使用，若要域名应在迁移前选定。”仅改路径不会换 IndexedDB，改协议、主机或端口才会。线上当前证书与续期状态**未核实**。[server/deploy.sh:11](/Users/ronny/VscodeProjects/kids-typing/server/deploy.sh:11) · [server/Caddyfile:8](/Users/ronny/VscodeProjects/kids-typing/server/Caddyfile:8) · [.github/workflows/deploy.yml:35](/Users/ronny/VscodeProjects/kids-typing/.github/workflows/deploy.yml:35) · [Let’s Encrypt IP 证书说明](https://letsencrypt.org/2026/01/15/6day-and-ip-general-availability)

12. **[重要] 根路径部署后，孩子端 Service Worker 可能把后台深链接返回成练习首页**（§1.2、§5.3、§8，第 18、72、80、100 行）  
    当前生成的 `dist/sw.js` 对导航请求回退到 `index.html`，没有路径排除。预缓存还匹配构建目录内全部 JS、CSS、HTML，后台若放在同一产物目录也会被纳入。**建议补入**“限制孩子端 SW 作用域，或为导航回退排除 `/admin`、`/api`、`/v1`，预缓存排除后台产物。认证 API 响应使用 `no-store`。在 SW 已接管的浏览器里，直接刷新后台详情、打开 API 路径、断网刷新孩子端，分别验证返回内容。”该导航风险针对页面导航，普通 API `fetch` 要单独验收。[vite.config.ts:12](/Users/ronny/VscodeProjects/kids-typing/vite.config.ts:12) · [dist/sw.js:1](/Users/ronny/VscodeProjects/kids-typing/dist/sw.js:1) · [Workbox 导航路由](https://developer.chrome.com/docs/workbox/modules/workbox-routing)

13. **[重要] SQLite 上线后，现有定时备份不能作为恢复保证**（§1.1、§8.9、§9，第 17、110、121 行）  
    当前 cron 直接 `tar` 正在使用的 `/data`。数据库及其日志在归档期间可能变化；重启同一容器通过，也没有验证备份可恢复。**建议补入**“数据库放在持久卷，备份任务先生成 SQLite 一致性快照，再归档。验收在全新数据目录恢复最近备份，核对家庭、成员、练习数及删除状态；保留旧 JSON 的迁移和恢复路径。”[server/deploy.sh:17](/Users/ronny/VscodeProjects/kids-typing/server/deploy.sh:17) · [server/deploy.sh:23](/Users/ronny/VscodeProjects/kids-typing/server/deploy.sh:23) · [SQLite 在线备份说明](https://www.sqlite.org/backup.html)

14. **[重要] “本地 PIN 无盐”是事实错误，迁移建议也无法直接执行**（§0、§3、§7，第 10、36、92 行）  
    `setPin()` 已用 `crypto.randomUUID()` 生成盐，保存 `salt:SHA-256(salt + pin)`。我调用现有实现复核，同一 PIN 设置两次产生不同存值。风险是四位 PIN 配合快速哈希仍可离线枚举，导出文件也不含 PIN。**建议替换为**“本机已有随机盐。保留旧格式验证，在家长下次成功输入 PIN 后升级为带版本和参数的浏览器慢哈希，例如 Web Crypto PBKDF2。服务端独立设置家庭 PIN，使用 Node `scrypt`；禁止上传旧摘要充当 PIN。”[src/store/repo.ts:230](/Users/ronny/VscodeProjects/kids-typing/src/store/repo.ts:230) · [src/store/repo.ts:142](/Users/ronny/VscodeProjects/kids-typing/src/store/repo.ts:142)

15. **[重要] “全部从 sessions 实时计算”有误，直接复用进步页会得到错误的历史范围**（§0、§4、§5.3、§8.5，第 9、43–44、75、106 行）  
    热力图和手指统计读 `keyStats`，星星、通关数和最快速度读 `progress`。家长周报查询全部 session，进步页只拿“本周一前推 7 天”以来的数据，却用它显示总时长、五周日历和前两周对比。`selectProfile()` 还会补发勋章并写库。**建议改为**“抽出接收成员和统计结果的只读展示组件，每个指标显式指定数据源与时间窗口。家长和后台查看详情不切换当前练习成员。用至少五周固定数据验证累计、日历和对比窗口。”[src/ui/pages/Progress.svelte:14](/Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Progress.svelte:14) · [src/ui/pages/Progress.svelte:54](/Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Progress.svelte:54) · [src/ui/pages/Parent.svelte:50](/Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Parent.svelte:50) · [src/ui/state.svelte.ts:193](/Users/ronny/VscodeProjects/kids-typing/src/ui/state.svelte.ts:193)

16. **[重要] 推荐的“有效练习”会把游戏计入活跃，并与现有练习天数冲突**（§4、§5.2、§8.5，第 42、59–63、106 行）  
    游戏把得分写入 `targetChars`，固定 `accuracy=1`、`wpm=0`。一局有得分的 30 秒游戏即可满足推荐条件。另用同一条 30 秒课程复核，现有家长周报计 **1 天**，成员进步页计 **0 天**。**建议补入**“有效练习显式列出 `lesson/drill`、毫秒阈值、未完成及引导课的处理；游戏单列。各页用同一规则判断某自然日是否活跃。现有‘完成一课即可达成每日目标’独立保留。”用 29,999 毫秒、30,000 毫秒、短课通关和有得分游戏验收。[src/ui/state.svelte.ts:388](/Users/ronny/VscodeProjects/kids-typing/src/ui/state.svelte.ts:388) · [src/engine/stats.ts:115](/Users/ronny/VscodeProjects/kids-typing/src/engine/stats.ts:115) · [src/ui/pages/Progress.svelte:67](/Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Progress.svelte:67) · [src/engine/goal.ts:28](/Users/ronny/VscodeProjects/kids-typing/src/engine/goal.ts:28)

17. **[重要] 准确率、WPM 和“错误次数”缺少能直接计算的口径**（§4、§5.2–5.3，第 41–44、62、76 行）  
    未完成课程的 `targetChars` 仍是整课长度；`correctChars` 在引擎摘要中存在，持久化时未保存。`extraErrors` 只计同一目标首次按错后的额外错误。现有平均准确率按完成课次数平均，速度趋势排除中文输入法课。**建议补入**“第一版学习效果仅统计完成的非引导课。准确率取 `ΣfirstTryCorrect / ΣtargetChars`；按字符加权的键盘 WPM 取 `Σ(wpm × targetChars) / ΣtargetChars`，中文另列 CPM。完整键盘课总错键数取 `targetChars − firstTryCorrect + extraErrors`。无样本显示‘—’。”若要计入未完成练习，先决定新增字段和历史兼容口径。[src/engine/session.ts:95](/Users/ronny/VscodeProjects/kids-typing/src/engine/session.ts:95) · [src/engine/session.ts:157](/Users/ronny/VscodeProjects/kids-typing/src/engine/session.ts:157) · [src/store/db.ts:41](/Users/ronny/VscodeProjects/kids-typing/src/store/db.ts:41) · [src/engine/stats.ts:86](/Users/ronny/VscodeProjects/kids-typing/src/engine/stats.ts:86)

18. **[重要] 30 天压缩会写回本机，不能承诺每条历史记录都有逐键详情**（§0、§5.3、§6，第 12、76、84–86 行）  
    用现有函数复核，31 天前的一条课程和一条游戏，压缩后只剩课程，且 `perKey={}`。同步合并结果还会写回 IndexedDB。累计 `keyStats` 无法还原某一节课；其他设备或早期备份则可能仍有完整数据。**建议补入**“迁移优先保留同一练习的完整明细。历史缺失显示‘旧版未保留’，不能显示为零错误；缺失的游戏不计作已知零次。明确新服务从何时、按什么期限保留明细，并在历史图表标出覆盖范围。”[src/store/sync.ts:89](/Users/ronny/VscodeProjects/kids-typing/src/store/sync.ts:89) · [src/store/sync.ts:135](/Users/ronny/VscodeProjects/kids-typing/src/store/sync.ts:135) · [src/store/sync.ts:254](/Users/ronny/VscodeProjects/kids-typing/src/store/sync.ts:254)

19. **[重要] 指定上海时区后，现有前端仍会按设备本地日期分桶**（§1.6、§4、§5.2，第 22、43、54、63 行）  
    `dayStart()`、`weekStart()` 使用本机 `setHours/getDay`，页面还单独计算“今天是周几”。仅调整服务器时区无法保证家庭页与后台一致。**建议补入**“时间戳存 UTC 毫秒，按 `startedAt` 归属上海自然日，查询区间统一为左闭右开，迟到上传回填练习发生日。WAU/MAU 明确取哪个自然周/月，自定义日期范围是否影响它们。用设备时区非上海、上海周日跨周一及月末跨月验收。”[src/engine/stats.ts:7](/Users/ronny/VscodeProjects/kids-typing/src/engine/stats.ts:7) · [src/engine/goal.ts:12](/Users/ronny/VscodeProjects/kids-typing/src/engine/goal.ts:12) · [src/ui/pages/Progress.svelte:46](/Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Progress.svelte:46)

20. **[重要] Dashboard 混用了注册总量、当前存量和期间事件**（§1.5、§5.2，第 21、58–65 行）  
    “非活跃家庭＝家庭总数−活跃家庭”未说明是否含禁用家庭、期末以后注册的家庭。新家庭在创建第一个成员前属于 0 人，规模分布却从 1 人起。旧档案本来已有 `createdAt`，整批迁入当天也不等于当天新增儿童。**建议补入**“为每项指标指定统计对象、截至时间、禁用与删除规则。活跃与非活跃使用同一家庭集合；平均成员数的分子分母使用同一集合；规模增加 0 人档。区分档案原始创建时间和加入平台时间。若按现存成员重算历史，明确删除会改写哪些历史卡片及趋势。”[src/store/repo.ts:36](/Users/ronny/VscodeProjects/kids-typing/src/store/repo.ts:36) · [src/store/repo.ts:53](/Users/ronny/VscodeProjects/kids-typing/src/store/repo.ts:53) · [src/ui/pages/Profiles.svelte:11](/Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Profiles.svelte:11)

21. **[重要] “每个单元至少一星通关”与当前课程进度不是同一指标**（§4、§5.2、§8.5，第 43、62、106 行）  
    当前 `isCleared()` 把待回炉也算作已打通，引导课完成即可通过，小考不阻塞后续学习；进步页统计小岛时排除引导课。“单元至少一星”还可能被解释为本单元任一课得星。**建议补入**“地图沿用现有解锁规则。后台单元达标另行定义，例如该单元全部非引导课各获至少一星，明确是否包含小考。标明是截至期末已达标，还是期间首次达标。用仅一课得星、零星待回炉、小考未过三组数据验收。”[src/engine/progress.ts:54](/Users/ronny/VscodeProjects/kids-typing/src/engine/progress.ts:54) · [src/engine/progress.ts:75](/Users/ronny/VscodeProjects/kids-typing/src/engine/progress.ts:75) · [src/ui/pages/Progress.svelte:82](/Users/ronny/VscodeProjects/kids-typing/src/ui/pages/Progress.svelte:82)

22. **[重要] “所有下钻列表条数等于卡片数字”无法验收**（§5.2–5.3、§8.5、§8.7，第 67、72、76、106、108 行）  
    分钟、WPM、准确率、平均成员数都不是行数。一个成员练两次，活跃成员卡为 1，练习列表有 2 条；分页后当页条数也不是总数。**建议替换为**“计数卡下钻到相同去重维度，比较服务端 `total`；时长和平均值卡比较筛选结果的汇总值。卡片与详情须使用相同家庭、成员、时间范围、有效性规则和数据截至点。离线待上传时显示状态，上传确认后再核对在线各页。”[src/engine/stats.ts:87](/Users/ronny/VscodeProjects/kids-typing/src/engine/stats.ts:87) · [src/ui/state.svelte.ts:101](/Users/ronny/VscodeProjects/kids-typing/src/ui/state.svelte.ts:101)

23. **[重要] `node:sqlite` 可用，但共享 `stats.ts` 和 500ms 性能目标缺少运行条件**（§1.1、§4、§5.2，第 17、44、69 行）  
    本机实测 Node `v20.19.5`。Node 22.13 已可免标志使用 `node:sqlite`，部署脚本使用浮动的 `node:22-alpine`，线上实际补丁版**未核实**。`stats.ts` 有无扩展名的相对导入，当前部署也不会复制它。`DatabaseSync` 查询同步执行，一次聚合达标仍可能阻塞练习写入。**建议补入**“固定经验证的 Node 镜像；共享逻辑构建为 Node 可运行的产物，或让在线各页使用同一统计 API，并用固定样本核对离线实现。百万记录压测记录硬件、并发、冷热状态、Dashboard p95 和同期上传延迟。”[src/engine/stats.ts:2](/Users/ronny/VscodeProjects/kids-typing/src/engine/stats.ts:2) · [tsconfig.json:5](/Users/ronny/VscodeProjects/kids-typing/tsconfig.json:5) · [server/deploy.sh:18](/Users/ronny/VscodeProjects/kids-typing/server/deploy.sh:18) · [Node SQLite 文档](https://nodejs.org/download/release/v22.13.0/docs/api/sqlite.html) · [Node TypeScript 模块规则](https://nodejs.org/download/release/v22.13.0/docs/api/typescript.html)

24. **[重要] 服务端测试示例使用 Vitest，现有浏览器验收也没有启动同源 API**（§8，第 100–111 行）  
    `server/sync.test.mjs` 从 `vitest` 导入测试函数，已由 `npm test` 收集。Playwright 目前只启动 `/kids-typing/` 下的 Vite preview。照抄示例再执行 `node --test`，或只让旧冒烟用例变绿，都不能证明新认证流程工作。**建议替换为**“服务端测试沿用 Vitest 并接入 `npm test`。E2E 启动临时数据库、真实 API 和同源前端，在两个独立浏览器上下文验证登录、禁用、迁移和离线重传；另用同一个上下文验证换家庭。管理员初始化分别覆盖空库无环境变量、首次建号、已有管理员重启。”[server/sync.test.mjs:1](/Users/ronny/VscodeProjects/kids-typing/server/sync.test.mjs:1) · [vite.config.ts:29](/Users/ronny/VscodeProjects/kids-typing/vite.config.ts:29) · [playwright.config.ts:7](/Users/ronny/VscodeProjects/kids-typing/playwright.config.ts:7)

25. **[建议] 两个方案停点的批准对象不清楚，旧设计的优先级也应写明**（§0、§1、§8–9，第 7、15、100、116–121 行）  
    第一个 ⏸ 在独立审查前，第二个在审查后；执行者不知道第一次确认只拍板六项决策，还是已经批准整份设计。旧开发提示词又把原设计列为唯一需求来源，并固定 Pages 部署。**建议替换为**“第一次 ⏸ 只确认第 1 节产品决策。随后完善设计并独立审查，第二次 ⏸ 批准实施范围和验收口径。新需求以经确认的 `family-design.md` 为准，旧设计约束沿用到未变更部分。各开发阶段列出可演示结果和对应测试，本地提交按阶段执行；推送、发布、改服务器另行授权。”[docs/dev-prompt.md:4](/Users/ronny/VscodeProjects/kids-typing/docs/dev-prompt.md:4) · [docs/dev-prompt.md:16](/Users/ronny/VscodeProjects/kids-typing/docs/dev-prompt.md:16) · [docs/family-prompt.md:116](/Users/ronny/VscodeProjects/kids-typing/docs/family-prompt.md:116)

