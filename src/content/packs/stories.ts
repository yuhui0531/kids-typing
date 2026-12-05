// 海岛电台故事剧本包（状态图 × 事件模板），首发 3 个剧本，每个 16 个场景、3 个结局。

export type ScriptId = 'lighthouse' | 'submarine' | 'cloud';

export type SceneMood = 'harbor' | 'tower' | 'sea' | 'cave' | 'sky' | 'market' | 'music' | 'star';

export interface StoryEventTemplate {
  id: string;
  broadcast: string;
  weather: string;
  itemZh: string;
  codeWord: string;
}

export interface StoryChoiceDef {
  label: string;
  en: string;
  zh: string;
  to: string;
}

export interface StoryNodeDef {
  id: string;
  title: string;
  mood: SceneMood;
  text: string;
  choices?: readonly StoryChoiceDef[];
  ending?: {
    id: string;
    title: string;
    badgeTitle: string;
    epilogue: string;
  };
}

export interface StoryScriptDef {
  id: ScriptId;
  title: string;
  freq: string;
  tagline: string;
  color: string;
  start: string;
  events: readonly StoryEventTemplate[];
  nodes: Readonly<Record<string, StoryNodeDef>>;
}

export const STORY_SCRIPTS: readonly StoryScriptDef[] = [
  {
    id: 'lighthouse',
    title: '雾夜灯塔的秘密信号',
    freq: 'FM 88.6',
    tagline: '循着收音机里的摩斯滴答声，点亮沉睡的旧灯塔。',
    color: '#3a9bef',
    start: 'lh-dock',
    events: [
      {
        id: 'amber-fog',
        broadcast: '今夜海面飘起金色薄雾，旧灯塔每三秒闪一次微光。',
        weather: '金色薄雾',
        itemZh: '铜制风灯',
        codeWord: 'star',
      },
      {
        id: 'silver-tide',
        broadcast: '潮水带来银色荧光，海湾里传来低沉的鲸鱼呼唤。',
        weather: '银色夜潮',
        itemZh: '玻璃棱镜',
        codeWord: 'wave',
      },
      {
        id: 'breeze-bell',
        broadcast: '晚风摇响码头的铁铃，电台频道里夹着一段老船长留言。',
        weather: '清爽海风',
        itemZh: '航海罗盘',
        codeWord: 'bell',
      },
    ],
    nodes: {
      'lh-dock': {
        id: 'lh-dock',
        title: '雾气码头',
        mood: 'harbor',
        text: '收音机滋滋作响，在{weather}中灯塔栈桥若隐若现。岸边石墩上放着{itemZh}，铁门虚掩着。',
        choices: [
          { label: '推开灯塔铁门', en: 'open gate', zh: '推开铁门', to: 'lh-hall' },
          { label: '沿着礁石小路绕行', en: 'walk reef', zh: '走礁石路', to: 'lh-reef' },
        ],
      },
      'lh-hall': {
        id: 'lh-hall',
        title: '螺旋阶梯厅',
        mood: 'tower',
        text: '大厅里回荡着滴答声。螺旋铁梯通向高处，墙角的木桌上有本旧值班日记。',
        choices: [
          { label: '爬上螺旋铁梯', en: 'climb stairs', zh: '爬上铁梯', to: 'lh-bell' },
          { label: '翻开值班日记', en: 'read diary', zh: '翻看日记', to: 'lh-study' },
        ],
      },
      'lh-reef': {
        id: 'lh-reef',
        title: '听潮礁石湾',
        mood: 'sea',
        text: '海浪拍打石洞，里面隐约露出一条退潮通道，礁顶还挂着一只生锈的雾号。',
        choices: [
          { label: '吹响礁顶雾号', en: 'blow horn', zh: '吹响雾号', to: 'lh-nest' },
          { label: '钻进潮汐石洞', en: 'enter cave', zh: '钻进石洞', to: 'lh-pool' },
        ],
      },
      'lh-bell': {
        id: 'lh-bell',
        title: '青铜雾钟室',
        mood: 'tower',
        text: '大雾钟静止不动，拉绳系着一张纸条，写着今晚电台的暗号：{codeWord}。',
        choices: [
          { label: '敲响青铜雾钟', en: 'ring bell', zh: '敲响雾钟', to: 'lh-lens' },
          { label: '查看壁橱机关', en: 'check box', zh: '查看壁橱', to: 'lh-gear' },
        ],
      },
      'lh-study': {
        id: 'lh-study',
        title: '船长旧书房',
        mood: 'tower',
        text: '日记里夹着半张残缺星图，书架后传出微弱的海水回声和电波声。',
        choices: [
          { label: '按下书架暗钮', en: 'press button', zh: '按下暗钮', to: 'lh-vault' },
          { label: '带着星图上楼', en: 'take map', zh: '拿走星图', to: 'lh-gear' },
        ],
      },
      'lh-nest': {
        id: 'lh-nest',
        title: '海鸥观景台',
        mood: 'sky',
        text: '雾号引来一只戴小红帽的海鸥，它衔着发光钥匙，拍拍翅膀示意你跟它走。',
        choices: [
          { label: '接过发光钥匙', en: 'take key', zh: '接过钥匙', to: 'lh-lens' },
          { label: '调频收听鲸歌', en: 'tune radio', zh: '调频收听', to: 'lh-sonar' },
        ],
      },
      'lh-pool': {
        id: 'lh-pool',
        title: '地下蓄水池',
        mood: 'cave',
        text: '石洞连着灯塔底座的蓄水池，水面漂着发光藻类，墙上嵌着老式海底传声筒。',
        choices: [
          { label: '靠近传声筒倾听', en: 'listen pipe', zh: '倾听回声', to: 'lh-sonar' },
          { label: '划小木筏去密室', en: 'row boat', zh: '划小木筏', to: 'lh-vault' },
        ],
      },
      'lh-lens': {
        id: 'lh-lens',
        title: '七彩棱镜阁楼',
        mood: 'star',
        text: '巨大的水晶透镜就在眼前！只要转动发条并校准角度，光芒就能在{weather}中照亮海面。',
        choices: [
          { label: '转动主灯发条', en: 'wind clock', zh: '转动发条', to: 'lh-deck' },
          { label: '擦亮彩虹棱镜', en: 'clean glass', zh: '擦亮棱镜', to: 'lh-prism' },
        ],
      },
      'lh-gear': {
        id: 'lh-gear',
        title: '钟表齿轮间',
        mood: 'tower',
        text: '铜齿轮卡住了一片贝壳，旁边仪表盘显示海底广播线和星图柜都连在这里。',
        choices: [
          { label: '取出卡住的贝壳', en: 'fix gear', zh: '修好齿轮', to: 'lh-prism' },
          { label: '拨动星图转盘', en: 'spin wheel', zh: '拨动转盘', to: 'lh-chart' },
        ],
      },
      'lh-sonar': {
        id: 'lh-sonar',
        title: '海底声呐室',
        mood: 'music',
        text: '声呐屏一闪一闪，远海的鲸鱼家族正绕着灯塔哼歌，等待岸上的回应电波。',
        choices: [
          { label: '发送暗号电波', en: 'send {codeWord}', zh: '发送暗号', to: 'lh-broadcast' },
          { label: '点亮水下信号灯', en: 'light sea', zh: '点亮水灯', to: 'lh-deck' },
        ],
      },
      'lh-vault': {
        id: 'lh-vault',
        title: '潮汐星图室',
        mood: 'cave',
        text: '石门背后藏着老船长的航海仪，桌面凹槽正好能放进你带着的{itemZh}。',
        choices: [
          { label: '放上随身信物', en: 'place item', zh: '放上信物', to: 'lh-chart' },
          { label: '接通应急电台', en: 'link wire', zh: '接通电线', to: 'lh-broadcast' },
        ],
      },
      'lh-deck': {
        id: 'lh-deck',
        title: '塔顶观星台',
        mood: 'star',
        text: '塔顶风声呼啸，云层裂开一道星河，主灯底座发出嗡嗡的预热声。',
        choices: [
          { label: '喊出暗号点亮灯塔', en: 'say {codeWord}', zh: '喊出暗号', to: 'lh-end-star' },
        ],
      },
      'lh-prism': {
        id: 'lh-prism',
        title: '折射光柱台',
        mood: 'star',
        text: '七片棱镜齐齐归位，连成一圈彩虹光环，只差最后一下按下主开关！',
        choices: [
          { label: '拉下主灯开关', en: 'pull switch', zh: '拉下开关', to: 'lh-end-star' },
          { label: '把光束照向星图', en: 'shine map', zh: '照亮星图', to: 'lh-end-map' },
        ],
      },
      'lh-broadcast': {
        id: 'lh-broadcast',
        title: '午夜电台',
        mood: 'music',
        text: '麦克风绿灯亮起，鲸鱼的歌声清澈地传进耳机，整个群岛都在等待开播！',
        choices: [{ label: '开启鲸歌广播', en: 'play song', zh: '开启广播', to: 'lh-end-whale' }],
      },
      'lh-chart': {
        id: 'lh-chart',
        title: '黄金航海盘',
        mood: 'harbor',
        text: '星光投射在地板上，拼出一座隐藏在珊瑚湾深处的秘密小岛坐标。',
        choices: [{ label: '记录秘密航线', en: 'save route', zh: '记录航线', to: 'lh-end-map' }],
      },
      'lh-end-star': {
        id: 'lh-end-star',
        title: '结局：星海守灯人',
        mood: 'star',
        text: '金色光柱划破{weather}，远海的帆船与小鲸鱼一起鸣笛致谢！你成了今晚的星海守灯人。',
        ending: {
          id: 'lh-starlight',
          title: '星海守灯人',
          badgeTitle: '雾夜灯塔 · 星海守灯人',
          epilogue: '七彩棱镜照亮海面，小八在塔顶记下了温暖的守夜日志。',
        },
      },
      'lh-end-whale': {
        id: 'lh-end-whale',
        title: '结局：鲸歌电台长',
        mood: 'music',
        text: 'FM 88.6 飘出温柔的鲸鱼大合唱，家家户户打开窗听得入迷，你收获了满海湾的掌声！',
        ending: {
          id: 'lh-whale',
          title: '鲸歌电台长',
          badgeTitle: '雾夜灯塔 · 鲸歌电台长',
          epilogue: '从此每周五夜晚，群岛都会准时收听鲸歌晚安频道。',
        },
      },
      'lh-end-map': {
        id: 'lh-end-map',
        title: '结局：藏宝航海家',
        mood: 'harbor',
        text: '完整的星图指向一座开满荧光花的珊瑚秘境，老船长的冒险精神由你接棒啦！',
        ending: {
          id: 'lh-map',
          title: '藏宝航海家',
          badgeTitle: '雾夜灯塔 · 藏宝航海家',
          epilogue: '新航线画进了群岛航海图，等着下一次晴天扬帆出发。',
        },
      },
    },
  },
  {
    id: 'submarine',
    title: '珊瑚深潜号大冒险',
    freq: 'FM 94.2',
    tagline: '驾驶黄色迷你潜艇潜入荧光海沟，帮海底邻居解开谜题。',
    color: '#3fbf84',
    start: 'sub-bay',
    events: [
      {
        id: 'warm-current',
        broadcast: '今日海底洋流温暖清澈，水母群像小灯笼一样飘过海沟。',
        weather: '温暖洋流',
        itemZh: '泡泡手电',
        codeWord: 'dive',
      },
      {
        id: 'pearl-glow',
        broadcast: '深海剧场今晚要开音乐会，巨蚌指挥却不见了她的银音叉。',
        weather: '珍珠微光',
        itemZh: '声波海螺',
        codeWord: 'glow',
      },
      {
        id: 'kelp-drift',
        broadcast: '海草森林飘来一张防水明信片，上面盖着百年前的沉船邮戳。',
        weather: '碧绿海草潮',
        itemZh: '防水邮袋',
        codeWord: 'reef',
      },
    ],
    nodes: {
      'sub-bay': {
        id: 'sub-bay',
        title: '浅滩下潜口',
        mood: 'sea',
        text: '珊瑚深潜号完成充氧！舱外是{weather}，副驾驶座备好了{itemZh}，两条航道正在前方展开。',
        choices: [
          { label: '驶进海草隧道', en: 'enter kelp', zh: '进海草道', to: 'sub-kelp' },
          { label: '游向水母灯谷', en: 'swim valley', zh: '去水母谷', to: 'sub-jelly' },
        ],
      },
      'sub-kelp': {
        id: 'sub-kelp',
        title: '海草大隧道',
        mood: 'sea',
        text: '高大的海藻像绿色窗帘轻轻摇晃，一只寄居蟹挥着小旗指向两个岔口。',
        choices: [
          { label: '探访沉船邮局', en: 'visit ship', zh: '去沉船局', to: 'sub-ship' },
          { label: '跟随小丑鱼群', en: 'follow fish', zh: '跟小丑鱼', to: 'sub-arch' },
        ],
      },
      'sub-jelly': {
        id: 'sub-jelly',
        title: '发光水母谷',
        mood: 'star',
        text: '半透明的水母随着节拍一明一暗，仪表盘收到了海沟暗号：{codeWord}。',
        choices: [
          { label: '打开泡泡探照灯', en: 'turn light', zh: '开探照灯', to: 'sub-arch' },
          { label: '潜向回声洞穴', en: 'dive cave', zh: '去回声洞', to: 'sub-echo' },
        ],
      },
      'sub-ship': {
        id: 'sub-ship',
        title: '沉船老邮局',
        mood: 'harbor',
        text: '木船柜台里整齐码着玻璃漂流瓶，一只海马邮差正发愁打不开生锈的邮筒。',
        choices: [
          { label: '帮忙拧开铜邮筒', en: 'open box', zh: '打开邮筒', to: 'sub-letter' },
          { label: '借看海底旧地图', en: 'check map', zh: '看旧地图', to: 'sub-vent' },
        ],
      },
      'sub-arch': {
        id: 'sub-arch',
        title: '双孔珊瑚拱门',
        mood: 'sea',
        text: '拱门左侧飘来叮咚琴声，右侧冒出一串串暖洋洋的温泉气泡。',
        choices: [
          { label: '穿过音乐拱门', en: 'pass arch', zh: '穿过拱门', to: 'sub-stage' },
          { label: '顺着气泡下潜', en: 'ride bubble', zh: '乘气泡潜', to: 'sub-vent' },
        ],
      },
      'sub-echo': {
        id: 'sub-echo',
        title: '七彩回声洞',
        mood: 'cave',
        text: '洞壁水晶会把声音弹回来变成和弦，墙缝里卡着一把闪亮的银音叉！',
        choices: [
          { label: '轻轻拔出银音叉', en: 'pull fork', zh: '取出音叉', to: 'sub-stage' },
          { label: '采集夜光珊瑚芽', en: 'pick bud', zh: '采珊瑚芽', to: 'sub-seed' },
        ],
      },
      'sub-letter': {
        id: 'sub-letter',
        title: '百年邮袋室',
        mood: 'harbor',
        text: '旧船舱的铜邮筒里躺着一封写给岸上小岛的百年纪念信，你小心把它封回玻璃漂流瓶，和{itemZh}一起稳稳收进潜艇储物格。',
        choices: [
          { label: '封好百年漂流瓶', en: 'pack mail', zh: '装好信件', to: 'sub-lift' },
          { label: '顺路听场彩排', en: 'hear band', zh: '听彩排曲', to: 'sub-shell' },
        ],
      },
      'sub-stage': {
        id: 'sub-stage',
        title: '巨蚌音乐剧场',
        mood: 'music',
        text: '贝壳舞台坐满了小鱼观众，舞台边架着备用音叉，后方还闪着通往暗谷苗圃的声呐信号！',
        choices: [
          { label: '敲响清脆音叉', en: 'tap fork', zh: '敲响音叉', to: 'sub-shell' },
          { label: '用声呐前往暗谷苗圃', en: 'send {codeWord}', zh: '发声呐码', to: 'sub-seed' },
        ],
      },
      'sub-vent': {
        id: 'sub-vent',
        title: '热泉气泡广场',
        mood: 'cave',
        text: '温热泉水不断向上翻涌，气泡推开了礁石旁通往百年邮袋室的暗门，石台上还长着珍贵的发光珊瑚芽。',
        choices: [
          { label: '顺水流进百年邮袋室', en: 'enter room', zh: '进邮袋室', to: 'sub-letter' },
          { label: '移栽发光珊瑚芽', en: 'plant bud', zh: '移栽芽苗', to: 'sub-seed' },
        ],
      },
      'sub-seed': {
        id: 'sub-seed',
        title: '暗谷苗圃台',
        mood: 'star',
        text: '暗谷土壤肥沃却缺少光亮，只要把身旁的夜光珊瑚芽种进苗圃，就能点亮整片山坡。',
        choices: [
          { label: '种下夜光珊瑚芽', en: 'grow coral', zh: '种珊瑚芽', to: 'sub-garden-prep' },
        ],
      },
      'sub-shell': {
        id: 'sub-shell',
        title: '珍珠指挥台',
        mood: 'music',
        text: '第一声叮咚响起，所有小海螺、螃蟹鼓手都摆好了姿势，只等你挥棒开演！',
        choices: [
          { label: '挥棒奏响交响曲', en: 'play music', zh: '奏响乐曲', to: 'sub-end-pearl' },
        ],
      },
      'sub-lift': {
        id: 'sub-lift',
        title: '阳光海面出口',
        mood: 'harbor',
        text: '潜艇顶开浪花浮出水面，码头上大家正朝你挥手，准备迎接沉睡百年的问候！',
        choices: [{ label: '递出百年漂流瓶', en: 'give mail', zh: '送出信件', to: 'sub-end-post' }],
      },
      'sub-garden-prep': {
        id: 'sub-garden-prep',
        title: '荧光花谷前哨',
        mood: 'star',
        text: '珊瑚芽吸饱了{weather}，一瓣瓣舒展开来，只需输入最后一道唤醒暗号！',
        choices: [
          { label: '喊出暗号唤醒花谷', en: 'say {codeWord}', zh: '喊出暗号', to: 'sub-end-garden' },
        ],
      },
      'sub-end-pearl': {
        id: 'sub-end-pearl',
        title: '结局：珍珠音乐家',
        mood: 'music',
        text: '气泡化作五线谱升上海面，海底交响乐通过 FM 94.2 传遍群岛，你成了最受欢迎的珍珠音乐家！',
        ending: {
          id: 'sub-pearl',
          title: '珍珠音乐家',
          badgeTitle: '珊瑚深潜号 · 珍珠音乐家',
          epilogue: '巨蚌送给小八一枚会哼歌的小珍珠作为安可礼物。',
        },
      },
      'sub-end-post': {
        id: 'sub-end-post',
        title: '结局：深海老邮差',
        mood: 'harbor',
        text: '百年漂流瓶终于送到岛民手中，里面竟是一张写着“祝未来天天开心”的画片！',
        ending: {
          id: 'sub-post',
          title: '深海老邮差',
          badgeTitle: '珊瑚深潜号 · 深海老邮差',
          epilogue: '沉船邮局重新挂牌营业，小八被评为荣誉深海邮差。',
        },
      },
      'sub-end-garden': {
        id: 'sub-end-garden',
        title: '结局：发光花匠',
        mood: 'star',
        text: '无数夜光珊瑚同时绽放，漆黑海沟变成了一座五彩缤纷的水下星空花园！',
        ending: {
          id: 'sub-garden',
          title: '发光花匠',
          badgeTitle: '珊瑚深潜号 · 发光花匠',
          epilogue: '迷路的小海龟再也不怕黑，顺着花谷光芒游回家。',
        },
      },
    },
  },
  {
    id: 'cloud',
    title: '风筝邮差的云端频道',
    freq: 'FM 102.5',
    tagline: '乘上热气球电台追回飘走的纸风筝与七音风铃。',
    color: '#ffbe2e',
    start: 'cld-hill',
    events: [
      {
        id: 'rainbow-wind',
        broadcast: '今天的季风带着棉花糖香气，把十只纸风筝吹上了云朵港。',
        weather: '彩虹季风',
        itemZh: '风筝线轴',
        codeWord: 'wind',
      },
      {
        id: 'sun-shower',
        broadcast: '太阳雨刚停，天边架起双层彩虹，云梯站台传出叮当铃声。',
        weather: '太阳雨雾',
        itemZh: '云朵网兜',
        codeWord: 'kite',
      },
      {
        id: 'golden-noon',
        broadcast: '午后晴空万里，风车山坡的气流最适合热气球电台起飞。',
        weather: '暖阳气流',
        itemZh: '铜制风铃',
        codeWord: 'bell',
      },
    ],
    nodes: {
      'cld-hill': {
        id: 'cld-hill',
        title: '风车起飞坡',
        mood: 'sky',
        text: '{weather}轻轻鼓起热气球！吊篮里装好了{itemZh}，远方云层闪着纸风筝的彩尾。',
        choices: [
          { label: '加热气球升空', en: 'rise up', zh: '升上天空', to: 'cld-stairs' },
          { label: '顺着风车谷滑翔', en: 'ride wind', zh: '顺风滑翔', to: 'cld-market' },
        ],
      },
      'cld-stairs': {
        id: 'cld-stairs',
        title: '云梯小站台',
        mood: 'sky',
        text: '白胖胖的云阶排成站台，候车牌写着云端电台暗号：{codeWord}。',
        choices: [
          { label: '登上风向标高塔', en: 'climb tower', zh: '登风向塔', to: 'cld-vane' },
          { label: '逛逛棉花糖集市', en: 'visit shop', zh: '逛云集市', to: 'cld-market' },
        ],
      },
      'cld-market': {
        id: 'cld-market',
        title: '棉花糖云集市',
        mood: 'market',
        text: '云雀摊主在卖会冒泡的彩虹汽水，摊位屋檐上正挂着两只淘气的纸风筝！',
        choices: [
          { label: '收拢淘气纸风筝', en: 'catch kite', zh: '收纸风筝', to: 'cld-fleet' },
          { label: '打听风铃的下落', en: 'ask bird', zh: '询问云雀', to: 'cld-drum' },
        ],
      },
      'cld-vane': {
        id: 'cld-vane',
        title: '铜鸡风向塔',
        mood: 'tower',
        text: '塔顶风向标转得飞快，挂在铁环上的七音风铃少了一枚高音铃铛。',
        choices: [
          { label: '听风找回铃铛', en: 'find bell', zh: '寻找铃铛', to: 'cld-drum' },
          { label: '飞往雨滴玻璃房', en: 'fly house', zh: '去雨滴房', to: 'cld-glass' },
        ],
      },
      'cld-drum': {
        id: 'cld-drum',
        title: '软绵雷声鼓房',
        mood: 'music',
        text: '小雷公把失散的高音铃铛当成小鼓槌，只要陪它打一段节拍它就乐意归还！',
        choices: [
          { label: '拍打轻快云鼓', en: 'beat drum', zh: '拍打云鼓', to: 'cld-chime-rack' },
          { label: '送它一枚纸风筝', en: 'give kite', zh: '送纸风筝', to: 'cld-fleet' },
        ],
      },
      'cld-fleet': {
        id: 'cld-fleet',
        title: '风筝集合湾',
        mood: 'sky',
        text: '十只红蓝黄绿的纸风筝围着热气球打转，线头缠在了一起。',
        choices: [
          { label: '耐心解开风筝线', en: 'fix line', zh: '解开丝线', to: 'cld-parade' },
          { label: '借风飘去彩虹桥', en: 'sail cloud', zh: '去彩虹桥', to: 'cld-bridge' },
        ],
      },
      'cld-glass': {
        id: 'cld-glass',
        title: '雨滴玻璃温室',
        mood: 'market',
        text: '透明水珠像水晶葡萄挂满藤蔓，小岛上的花田正盼着一场清凉太阳雨，屋檐外还传来鼓房的叮当声。',
        choices: [
          { label: '收集闪亮阳光雨', en: 'pack rain', zh: '收集雨露', to: 'cld-bridge' },
          { label: '循着铃声去鼓房', en: 'visit drum', zh: '去雷鼓房', to: 'cld-drum' },
        ],
      },
      'cld-chime-rack': {
        id: 'cld-chime-rack',
        title: '云端调音架',
        mood: 'music',
        text: '六枚铜铃排成一列，微风穿过{weather}，正等待你把找回的第七枚高音铜铃挂上去。',
        choices: [
          { label: '挂上第七枚风铃', en: 'hang bell', zh: '挂上风铃', to: 'cld-stage' },
        ],
      },
      'cld-parade': {
        id: 'cld-parade',
        title: '万筝领航道',
        mood: 'sky',
        text: '所有纸风筝排成整齐的人字队形，风筝线绷得笔直，吊篮里的{itemZh}也跟着轻轻晃动！',
        choices: [{ label: '拉稳线轴出发', en: 'hold line', zh: '拉稳线轴', to: 'cld-dive' }],
      },
      'cld-bridge': {
        id: 'cld-bridge',
        title: '七色彩虹桥头',
        mood: 'star',
        text: '阳光雨露在桥头折射出七彩光晕，下方干渴的椰树山坡就在眼皮底下。',
        choices: [{ label: '打开洒水云阀', en: 'open rain', zh: '打开云阀', to: 'cld-shower' }],
      },
      'cld-stage': {
        id: 'cld-stage',
        title: '天空音乐台',
        mood: 'music',
        text: '七音风铃随风摇摆，清亮音符顺着 FM 102.5 飘向整片群岛！',
        choices: [{ label: '摇响风铃和弦', en: 'ring chime', zh: '奏响风铃', to: 'cld-end-chime' }],
      },
      'cld-dive': {
        id: 'cld-dive',
        title: '广场降落坪',
        mood: 'harbor',
        text: '小朋友们仰起头欢呼，风筝队列正稳稳朝群岛广场俯冲降落！',
        choices: [
          { label: '引导风筝平安降落', en: 'land kite', zh: '引导降落', to: 'cld-end-kite' },
        ],
      },
      'cld-shower': {
        id: 'cld-shower',
        title: '太阳雨露台',
        mood: 'star',
        text: '晶莹水珠在阳光下像小星星一样飘落，喊出暗号就能织出最美彩虹！',
        choices: [
          { label: '喊出暗号播撒太阳雨', en: 'say {codeWord}', zh: '喊出暗号', to: 'cld-end-rain' },
        ],
      },
      'cld-end-chime': {
        id: 'cld-end-chime',
        title: '结局：云端调音师',
        mood: 'music',
        text: '七音风铃重新唱起欢快旋律，海风每次吹过群岛都带着叮当笑声，你成了云端调音师！',
        ending: {
          id: 'cld-chime',
          title: '云端调音师',
          badgeTitle: '风筝邮差 · 云端调音师',
          epilogue: '每当起风的时候，岛上人人都会抬头听那段温柔的铃声。',
        },
      },
      'cld-end-kite': {
        id: 'cld-end-kite',
        title: '结局：万筝领航员',
        mood: 'sky',
        text: '满天纸风筝排成彩虹长龙飞回广场，每个孩子都接住了自己心爱的风筝！',
        ending: {
          id: 'cld-kite',
          title: '万筝领航员',
          badgeTitle: '风筝邮差 · 万筝领航员',
          epilogue: '大家在风筝尾巴写上感谢话语，送给了热气球电台长小八。',
        },
      },
      'cld-end-rain': {
        id: 'cld-end-rain',
        title: '结局：彩虹园丁',
        mood: 'star',
        text: '细密温暖的太阳雨浇醒了整座花田，天边挂起一道超大双彩虹，你成了群岛的彩虹园丁！',
        ending: {
          id: 'cld-rain',
          title: '彩虹园丁',
          badgeTitle: '风筝邮差 · 彩虹园丁',
          epilogue: '小岛上的向日葵和椰子树全都亮晶晶地舒展开了叶子。',
        },
      },
    },
  },
];

export const STORY_BY_ID: Readonly<Record<ScriptId, StoryScriptDef>> = Object.fromEntries(
  STORY_SCRIPTS.map((script) => [script.id, script]),
) as Record<ScriptId, StoryScriptDef>;

export const STORY_ENDINGS: ReadonlyMap<
  string,
  { scriptId: ScriptId; badgeTitle: string; title: string }
> = new Map(
  STORY_SCRIPTS.flatMap((script) =>
    Object.values(script.nodes).flatMap((node) =>
      node.ending
        ? [
            [
              node.ending.id,
              {
                scriptId: script.id,
                badgeTitle: node.ending.badgeTitle,
                title: node.ending.title,
              },
            ] as const,
          ]
        : [],
    ),
  ),
);
