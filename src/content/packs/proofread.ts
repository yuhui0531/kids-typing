// 海风校对员题库：数量校对、字母编号校对、中文短词语义校对三个层次（共 25 道人工核对题例）。
export type ProofreadLayer = 'quantity' | 'label' | 'semantic';

export type ProofreadVisualKind =
  | 'pear-crate'
  | 'harbor-boats'
  | 'lantern-rack'
  | 'shell-tray'
  | 'fish-basket'
  | 'salt-sacks'
  | 'apple-bowl'
  | 'starfish-shore'
  | 'label-flag'
  | 'label-glass'
  | 'label-hall'
  | 'label-fish'
  | 'label-pear'
  | 'label-ship'
  | 'label-port'
  | 'label-dock'
  | 'label-sand'
  | 'sem-ship-arrival'
  | 'sem-harbor-sail'
  | 'sem-fruit-taste'
  | 'sem-lighthouse'
  | 'sem-compass-dock'
  | 'sem-umbrella'
  | 'sem-shop-door'
  | 'sem-wind-sail';

export interface ProofreadField {
  readonly id: string;
  readonly label: string;
  readonly sourceValue: string;
  readonly docValue: string;
  readonly expectedValue: string;
  readonly isDiff: boolean;
}

export interface ProofreadItem {
  readonly id: string;
  readonly layer: ProofreadLayer;
  readonly title: string;
  readonly speaker: string;
  readonly docTitle: string;
  readonly sourceText: string;
  readonly fields: readonly [ProofreadField, ProofreadField, ProofreadField];
  readonly diffFieldId: string;
  readonly wrongValue: string;
  readonly expectedValue: string;
  readonly requiredKeys: readonly string[];
  readonly requiresIme?: boolean;
  readonly pinyin?: string;
  readonly hintText: string;
  readonly visualKind: ProofreadVisualKind;
  readonly visualCounts?: readonly [number, number];
  readonly explainWrongField: string;
  readonly explainWrongValue: string;
  readonly explainSuccess: string;
}

interface RawProofreadDef {
  readonly id: string;
  readonly layer: ProofreadLayer;
  readonly title: string;
  readonly speaker: string;
  readonly docTitle: string;
  readonly sourceText: string;
  readonly fields: readonly [ProofreadField, ProofreadField, ProofreadField];
  readonly requiresIme?: boolean;
  readonly pinyin?: string;
  readonly hintText: string;
  readonly visualKind: ProofreadVisualKind;
  readonly visualCounts?: readonly [number, number];
  readonly explainWrongField: string;
  readonly explainWrongValue: string;
  readonly explainSuccess: string;
}

function sameField(id: string, label: string, value: string): ProofreadField {
  return {
    id,
    label,
    sourceValue: value,
    docValue: value,
    expectedValue: value,
    isDiff: false,
  };
}

function diffField(
  id: string,
  label: string,
  wrongValue: string,
  expectedValue: string,
): ProofreadField {
  return {
    id,
    label,
    sourceValue: expectedValue,
    docValue: wrongValue,
    expectedValue,
    isDiff: true,
  };
}

function defineItem(def: RawProofreadDef): ProofreadItem {
  const diff = def.fields.find((f) => f.isDiff);
  if (!diff || def.fields.filter((f) => f.isDiff).length !== 1) {
    throw new Error(`Proofread item ${def.id} must have exactly 1 diff field`);
  }
  const requiredKeys = def.requiresIme ? [] : [...new Set([...diff.expectedValue])];
  return {
    ...def,
    diffFieldId: diff.id,
    wrongValue: diff.docValue,
    expectedValue: diff.expectedValue,
    requiredKeys,
  };
}

export const PROOFREAD_ITEMS: readonly ProofreadItem[] = [
  // ================= 层次一：quantity（数量校对，8 题） =================
  defineItem({
    id: 'qty-pear-3',
    layer: 'quantity',
    title: '水果送货单',
    speaker: '海鸥阿白',
    docTitle: '待发送送货单',
    sourceText: '海鸥阿白传话：送 3 个梨去南仓。',
    fields: [
      sameField('item', '物品', '梨'),
      diffField('qty', '数量', '8', '3'),
      sameField('dest', '去向', '南仓'),
    ],
    hintText: '核对一下「数量」那一栏，原话是要送 3 个梨。',
    visualKind: 'pear-crate',
    visualCounts: [8, 3],
    explainWrongField: '物品和去向都和原话一样，再核对一下「数量」吧。',
    explainWrongValue: '原话写的是 3 个梨，请用数字键把数量改成 3。',
    explainSuccess: '改对啦！梨箱里从 8 个变成了刚刚好的 3 个梨。',
  }),
  defineItem({
    id: 'qty-boat-4',
    layer: 'quantity',
    title: '港湾停船表',
    speaker: '码头大叔',
    docTitle: '待发送停船表',
    sourceText: '码头大叔说：今天有 4 艘小船靠岸。',
    fields: [
      sameField('kind', '船只', '小船'),
      diffField('qty', '数量', '7', '4'),
      sameField('place', '停靠点', '浅滩'),
    ],
    hintText: '看看「数量」那一栏，今天靠岸的小船是 4 艘。',
    visualKind: 'harbor-boats',
    visualCounts: [7, 4],
    explainWrongField: '船只类型和停靠点都没错，错的是「数量」那一栏。',
    explainWrongValue: '看原话是 4 艘小船，按下数字键 4 改过来。',
    explainSuccess: '太准了！港湾上整整齐齐停着 4 艘小船。',
  }),
  defineItem({
    id: 'qty-lantern-6',
    layer: 'quantity',
    title: '灯塔补给单',
    speaker: '守塔员',
    docTitle: '待发送补给单',
    sourceText: '守塔员来信：东岸需要 6 盏提灯。',
    fields: [
      sameField('place', '地点', '东岸'),
      sameField('item', '物资', '提灯'),
      diffField('qty', '数量', '4', '6'),
    ],
    hintText: '最下面一行「数量」少算了，东岸需要 6 盏提灯。',
    visualKind: 'lantern-rack',
    visualCounts: [4, 6],
    explainWrongField: '地点和物资都核对无误，再看看「数量」写了多少？',
    explainWrongValue: '来信要的是 6 盏提灯，把数字改成 6 就好。',
    explainSuccess: '点亮啦！挂架上正好准备了 6 盏提灯。',
  }),
  defineItem({
    id: 'qty-shell-5',
    layer: 'quantity',
    title: '贝壳收集单',
    speaker: '小海豹波波',
    docTitle: '待发送收集单',
    sourceText: '小海豹说：沙滩拾到 5 枚星贝壳。',
    fields: [
      diffField('qty', '数量', '7', '5'),
      sameField('item', '物品', '星贝壳'),
      sameField('place', '来源', '沙滩'),
    ],
    hintText: '第一行「数量」写成了 7，原话是 5 枚星贝壳。',
    visualKind: 'shell-tray',
    visualCounts: [7, 5],
    explainWrongField: '物品和来源都写对了，不一样的是最上面的「数量」。',
    explainWrongValue: '原话是 5 枚星贝壳，用数字键输入 5。',
    explainSuccess: '收好啦！托盘里刚好是 5 枚星贝壳。',
  }),
  defineItem({
    id: 'qty-fish-7',
    layer: 'quantity',
    title: '鱼篓登记卡',
    speaker: '渔船船长',
    docTitle: '待发送渔获卡',
    sourceText: '渔船传话：今天一共装了 7 条银鱼。',
    fields: [
      sameField('item', '渔获', '银鱼'),
      diffField('qty', '数量', '5', '7'),
      sameField('time', '时段', '上午'),
    ],
    hintText: '中间这一行「数量」写少啦，应该改成 7。',
    visualKind: 'fish-basket',
    visualCounts: [5, 7],
    explainWrongField: '渔获和时段没有写错，请检查「数量」那一格。',
    explainWrongValue: '渔船一共装了 7 条银鱼，把数量改成 7 吧。',
    explainSuccess: '对啦！鱼篓里跃出整整 7 条银鱼。',
  }),
  defineItem({
    id: 'qty-crate-8',
    layer: 'quantity',
    title: '海盐入库单',
    speaker: '仓库管理员',
    docTitle: '待发送入库单',
    sourceText: '仓库管理员：北仓收到 8 袋海盐。',
    fields: [
      sameField('place', '仓库', '北仓'),
      sameField('item', '货物', '海盐'),
      diffField('qty', '数量', '3', '8'),
    ],
    hintText: '最后一行「数量」多看了，北仓收到 8 袋海盐。',
    visualKind: 'salt-sacks',
    visualCounts: [3, 8],
    explainWrongField: '仓库和货物名字都对，再仔细看最后一行「数量」。',
    explainWrongValue: '北仓收到的是 8 袋海盐，把 3 改成 8。',
    explainSuccess: '入库清楚！货板上摆满了 8 袋海盐。',
  }),
  defineItem({
    id: 'qty-apple-2',
    layer: 'quantity',
    title: '果篮盘点单',
    speaker: '小八',
    docTitle: '待发送盘点单',
    sourceText: '小八留言：桌上留了 2 个红苹果。',
    fields: [
      sameField('item', '水果', '红苹果'),
      diffField('qty', '数量', '9', '2'),
      sameField('place', '位置', '木桌'),
    ],
    hintText: '看看中间「数量」，桌上其实只留了 2 个红苹果。',
    visualKind: 'apple-bowl',
    visualCounts: [9, 2],
    explainWrongField: '水果和位置都没错，找一下数字不一样的那一行。',
    explainWrongValue: '桌上只留了 2 个红苹果，按数字键 2 改对。',
    explainSuccess: '改对啦！木盘里只留着 2 个红苹果，不会拿错。',
  }),
  defineItem({
    id: 'qty-star-10',
    layer: 'quantity',
    title: '海星放归卡',
    speaker: '小海龟',
    docTitle: '待发送放归卡',
    sourceText: '小海龟说：放回大海 10 只小海星。',
    fields: [
      diffField('qty', '数量', '1', '10'),
      sameField('item', '伙伴', '小海星'),
      sameField('dest', '去向', '大海'),
    ],
    hintText: '第一行「数量」少打了一个 0，应该是 10。',
    visualKind: 'starfish-shore',
    visualCounts: [1, 10],
    explainWrongField: '伙伴和去向都和原话相同，漏写零的是「数量」。',
    explainWrongValue: '是 10 只小海星，需要连续输入 1 和 0。',
    explainSuccess: '10 只小海星一起回大海啦，一只都没漏记！',
  }),

  // ================= 层次二：label（名称/编号校对，9 题） =================
  defineItem({
    id: 'label-flag',
    layer: 'label',
    title: '旗杆挂旗单',
    speaker: '信号员',
    docTitle: '待发送挂旗单',
    sourceText: '信号员通知：今天挂小旗 flag。',
    fields: [
      sameField('place', '位置', '塔顶'),
      diffField('code', '英文牌', 'glad', 'flag'),
      sameField('color', '颜色', '金色'),
    ],
    hintText: '第二行「英文牌」写错了，正确拼写是 flag（首字母 f）。',
    visualKind: 'label-flag',
    explainWrongField: '位置和颜色都对，只有「英文牌」写成了 glad。',
    explainWrongValue: '对照原话拼写：f-l-a-g（flag）。',
    explainSuccess: '旗杆升起亮金色小旗（flag）啦！',
  }),
  defineItem({
    id: 'label-glass',
    layer: 'label',
    title: '厨房借物条',
    speaker: '小厨师',
    docTitle: '待发送借物条',
    sourceText: '小厨师来信：请送玻璃杯 glass。',
    fields: [
      diffField('code', '物品名', 'flask', 'glass'),
      sameField('use', '用途', '装果汁'),
      sameField('from', '发件人', '小厨师'),
    ],
    hintText: '第一行「物品名」不是 flask，请改成 glass（g 开头）。',
    visualKind: 'label-glass',
    explainWrongField: '用途和发件人都没错，看看「物品名」那一格。',
    explainWrongValue: '原话要的是 glass，依次打出 g-l-a-s-s。',
    explainSuccess: '送对啦！货架摆出透明玻璃杯（glass）。',
  }),
  defineItem({
    id: 'label-hall-a',
    layer: 'label',
    title: '货厅分拣卡',
    speaker: '搬运队长',
    docTitle: '待发送分拣卡',
    sourceText: '队长吩咐：把箱子放进 hall a。',
    fields: [
      sameField('cargo', '货物', '干粮'),
      sameField('note', '备注', '防潮'),
      diffField('hall', '存放厅', 'hall s', 'hall a'),
    ],
    hintText: '最后一行「存放厅」末尾写成了 s，请改成 hall a。',
    visualKind: 'label-hall',
    explainWrongField: '货物和备注都相同，不一样的是「存放厅」的编号。',
    explainWrongValue: '原话是 hall a，别忘了中间空格和结尾的 a。',
    explainSuccess: '标牌换成了 hall a，货物不会送错门！',
  }),
  defineItem({
    id: 'label-fish',
    layer: 'label',
    title: '鲜货装箱签',
    speaker: '渔港管理员',
    docTitle: '待发送装箱签',
    sourceText: '渔港消息：这箱装的是 fish。',
    fields: [
      sameField('box', '货箱', '蓝箱'),
      diffField('name', '货名', 'dish', 'fish'),
      sameField('temp', '保存', '加冰'),
    ],
    hintText: '第二行「货名」把 fish 写成了 dish，改成 f-i-s-h。',
    visualKind: 'label-fish',
    explainWrongField: '货箱和保存方式都没错，看看「货名」首字母是不是写成了 d？',
    explainWrongValue: 'fish 表示鱼，dish 是盘子。请打出 f-i-s-h。',
    explainSuccess: '标签换成 fish 了，木箱里装好活蹦乱跳的小鱼！',
  }),
  defineItem({
    id: 'label-pear',
    layer: 'label',
    title: '果园发货单',
    speaker: '果农爷爷',
    docTitle: '待发送发货单',
    sourceText: '果农爷爷说：这筐装满 pear。',
    fields: [
      diffField('name', '英文名', 'bear', 'pear'),
      sameField('taste', '口感', '清甜'),
      sameField('from', '产地', '果园'),
    ],
    hintText: '第一行「英文名」错成了 bear（小熊），梨是 pear（p 开头）。',
    visualKind: 'label-pear',
    explainWrongField: '口感和产地都对，再仔细看「英文名」是不是写成了小熊 bear？',
    explainWrongValue: '梨是 pear，请用 p 开头拼出 p-e-a-r。',
    explainSuccess: '哈哈，差一个字母就成小熊啦！改成 pear 后筐里满满都是梨。',
  }),
  defineItem({
    id: 'label-ship',
    layer: 'label',
    title: '航道调度单',
    speaker: '引水员',
    docTitle: '待发送调度单',
    sourceText: '引水员通知：准备迎接 ship。',
    fields: [
      sameField('time', '时段', '清晨'),
      diffField('target', '迎接对象', 'shop', 'ship'),
      sameField('guide', '引导', '引水船'),
    ],
    hintText: '「迎接对象」写成了 shop（商店），轮船是 ship（第三个字母是 i）。',
    visualKind: 'label-ship',
    explainWrongField: '时段和引导都无误，出错的是「迎接对象」。',
    explainWrongValue: '轮船是 ship，不是商店 shop，请输入 s-h-i-p。',
    explainSuccess: '修正为 ship！远处的轮船正驶向码头。',
  }),
  defineItem({
    id: 'label-port',
    layer: 'label',
    title: '航图目的地',
    speaker: '小八船长',
    docTitle: '待发送航图卡',
    sourceText: '船长日志：目的地写 port。',
    fields: [
      sameField('wind', '风向', '微风'),
      sameField('captain', '记录人', '小八'),
      diffField('dest', '目的地', 'part', 'port'),
    ],
    hintText: '第三行「目的地」写成了 part，港口应该是 port（p-o-r-t）。',
    visualKind: 'label-port',
    explainWrongField: '风向和记录人都没写错，请核对「目的地」。',
    explainWrongValue: '港口是 port，第二个字母是 o 而不是 a。',
    explainSuccess: '航图目的地指向港口（port）啦！',
  }),
  defineItem({
    id: 'label-dock-a',
    layer: 'label',
    title: '停泊位牌',
    speaker: '港务长',
    docTitle: '待发送泊位牌',
    sourceText: '港务长广播：货船请停 dock a。',
    fields: [
      sameField('ship', '船名', '海风号'),
      diffField('berth', '泊位牌', 'dock s', 'dock a'),
      sameField('signal', '旗语', '绿旗'),
    ],
    hintText: '「泊位牌」最后一个字母写错了，请改成 dock a（中间有空格）。',
    visualKind: 'label-dock',
    explainWrongField: '船名和旗语都与广播一致，只有「泊位牌」不对。',
    explainWrongValue: '广播说的是 dock a，注意中间有空格、最后是 a。',
    explainSuccess: '泊位牌亮起 dock a，海风号稳稳停进 A 号泊位！',
  }),
  defineItem({
    id: 'label-sand',
    layer: 'label',
    title: '海湾材质签',
    speaker: '钳子蟹',
    docTitle: '待发送提示牌',
    sourceText: '小蟹提醒：这片滩涂写 sand。',
    fields: [
      sameField('area', '区域', '南湾'),
      sameField('warn', '提示', '小心脚滑'),
      diffField('ground', '地面牌', 'land', 'sand'),
    ],
    hintText: '第三行「地面牌」写成了 land，沙地是 sand（s 开头）。',
    visualKind: 'label-sand',
    explainWrongField: '区域和提示都没错，看看最后一行「地面牌」。',
    explainWrongValue: '沙子是 sand，把开头的 l 改成 s。',
    explainSuccess: '标识改成 sand，金灿灿的细沙滩标清楚啦！',
  }),

  // ================= 层次三：semantic（中文短词语义校对，8 题，需 10-1 解锁） =================
  defineItem({
    id: 'sem-arrived',
    layer: 'semantic',
    title: '到港通报单',
    speaker: '瞭望塔',
    docTitle: '待发送通报单',
    sourceText: '瞭望塔来信：货船还没到港，下午才靠岸。',
    fields: [
      sameField('ship', '船只', '货船'),
      diffField('status', '状态', '已经到港', '还没到港'),
      sameField('time', '靠岸时间', '下午'),
    ],
    requiresIme: true,
    pinyin: 'hai mei dao gang',
    hintText: '「状态」的意思写反了，用中文输入法改成「还没到港」（hai mei dao gang）。',
    visualKind: 'sem-ship-arrival',
    explainWrongField: '船只和靠岸时间都没错，问题在「状态」把意思写反了。',
    explainWrongValue: '用中文输入法打出「还没到港」并上屏，再按确认。',
    explainSuccess: '改对啦！告示改为「还没到港」，接货车队就不会白等了。',
  }),
  defineItem({
    id: 'sem-sail',
    layer: 'semantic',
    title: '出海天气牌',
    speaker: '气象站',
    docTitle: '待发送港口告示',
    sourceText: '气象站提醒：今天风大，渔船暂停出海。',
    fields: [
      sameField('weather', '海况', '风大'),
      diffField('order', '安排', '照常出海', '暂停出海'),
      sameField('place', '范围', '全港'),
    ],
    requiresIme: true,
    pinyin: 'zan ting chu hai',
    hintText: '风大不能照常走！把「安排」改成「暂停出海」（zan ting chu hai）。',
    visualKind: 'sem-harbor-sail',
    explainWrongField: '海况和范围都没错，「安排」却写成了照常出海！',
    explainWrongValue: '请用中文输入法打出「暂停出海」再提交。',
    explainSuccess: '安全第一！渔船看到「暂停出海」牌子，稳稳停回港湾。',
  }),
  defineItem({
    id: 'sem-taste',
    layer: 'semantic',
    title: '水果风味卡',
    speaker: '果农阿姨',
    docTitle: '待发送风味卡',
    sourceText: '果农阿姨留言：这筐蜜橘是甜的，可以吃。',
    fields: [
      sameField('fruit', '水果', '蜜橘'),
      diffField('taste', '味道', '是酸的', '是甜的'),
      sameField('note', '说明', '当日鲜采'),
    ],
    requiresIme: true,
    pinyin: 'shi tian de',
    hintText: '「味道」写成了酸的，快改成「是甜的」（shi tian de）。',
    visualKind: 'sem-fruit-taste',
    explainWrongField: '水果和说明都一致，只有「味道」跟原话相反。',
    explainWrongValue: '用输入法输入「是甜的」来更正标签。',
    explainSuccess: '标对味道啦！大家看到「是甜的」，开心地挑走了蜜橘。',
  }),
  defineItem({
    id: 'sem-lantern',
    layer: 'semantic',
    title: '灯塔值守规',
    speaker: '老灯塔员',
    docTitle: '待发送值守规',
    sourceText: '老灯塔员嘱咐：灯塔晚上亮灯，给夜船指路。',
    fields: [
      sameField('who', '对象', '灯塔'),
      sameField('duty', '目的', '给夜船指路'),
      diffField('rule', '规则', '晚上关灯', '晚上亮灯'),
    ],
    requiresIme: true,
    pinyin: 'wan shang liang deng',
    hintText: '最后一行「规则」写反了！请改成「晚上亮灯」（wan shang liang deng）。',
    visualKind: 'sem-lighthouse',
    explainWrongField: '对象和目的没写错，写反的是最后一行「规则」。',
    explainWrongValue: '灯塔必须晚上亮灯，用中文输入法打出「晚上亮灯」。',
    explainSuccess: '金色灯束重新亮起来啦！夜航的船儿看得清清楚楚。',
  }),
  defineItem({
    id: 'sem-dock',
    layer: 'semantic',
    title: '货物交接单',
    speaker: '小八',
    docTitle: '待发送交接单',
    sourceText: '小八传话：这箱书本放在东码头。',
    fields: [
      sameField('cargo', '物品', '书本'),
      sameField('sender', '留言人', '小八'),
      diffField('dock', '地点', '西码头', '东码头'),
    ],
    requiresIme: true,
    pinyin: 'dong ma tou',
    hintText: '「地点」写成了西码头，请改成「东码头」（dong ma tou）。',
    visualKind: 'sem-compass-dock',
    explainWrongField: '物品和留言人都没问题，错的是最下面的「地点」。',
    explainWrongValue: '原话是东码头，请打出「东码头」。',
    explainSuccess: '方向改对啦！书箱安稳送到东码头。',
  }),
  defineItem({
    id: 'sem-umbrella',
    layer: 'semantic',
    title: '出行小贴士',
    speaker: '小海鸥',
    docTitle: '待发送出行贴士',
    sourceText: '小海鸥报信：明天大晴天，不用带伞。',
    fields: [
      sameField('day', '时间', '明天'),
      diffField('tip', '提醒', '需要带伞', '不用带伞'),
      sameField('sky', '天气', '大晴天'),
    ],
    requiresIme: true,
    pinyin: 'bu yong dai san',
    hintText: '晴天不用带伞呀！把「提醒」改成「不用带伞」（bu yong dai san）。',
    visualKind: 'sem-umbrella',
    explainWrongField: '时间和天气都写对了，不一样的是「提醒」。',
    explainWrongValue: '明天晴天不用带伞，请打出「不用带伞」。',
    explainSuccess: '改对啦！明天背着轻快的小书包出门就行。',
  }),
  defineItem({
    id: 'sem-door',
    layer: 'semantic',
    title: '书屋营业牌',
    speaker: '海风书屋',
    docTitle: '待发送门牌',
    sourceText: '海风书屋告示：周六上午开门，欢迎来读绘本。',
    fields: [
      sameField('shop', '地点', '海风书屋'),
      sameField('day', '时间', '周六'),
      diffField('state', '状态', '上午关门', '上午开门'),
    ],
    requiresIme: true,
    pinyin: 'shang wu kai men',
    hintText: '门牌「状态」写反成关门啦，请改成「上午开门」（shang wu kai men）。',
    visualKind: 'sem-shop-door',
    explainWrongField: '地点和时间都一致，问题出在门牌「状态」。',
    explainWrongValue: '书屋欢迎大家来，请打出「上午开门」。',
    explainSuccess: '木门敞开亮起暖灯，「上午开门」挂上啦！',
  }),
  defineItem({
    id: 'sem-wind',
    layer: 'semantic',
    title: '帆船风向报',
    speaker: '航海日志',
    docTitle: '待发送风向报',
    sourceText: '航海日志：清晨顺风航行，船走得很稳。',
    fields: [
      sameField('time', '时间', '清晨'),
      diffField('wind', '风况', '逆风航行', '顺风航行'),
      sameField('feel', '状态', '很稳'),
    ],
    requiresIme: true,
    pinyin: 'shun feng hang xing',
    hintText: '「风况」不是逆风，请改成「顺风航行」（shun feng hang xing）。',
    visualKind: 'sem-wind-sail',
    explainWrongField: '时间和状态都对，请看「风况」这一格。',
    explainWrongValue: '清晨是顺风，请用中文输入法打出「顺风航行」。',
    explainSuccess: '白帆鼓起来了！顺风航行又稳又快。',
  }),
];

export const PROOFREAD_BY_ID = new Map<string, ProofreadItem>(
  PROOFREAD_ITEMS.map((item) => [item.id, item]),
);
