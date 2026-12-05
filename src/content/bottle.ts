import { extendVoyage } from './mail-voyage';
import { seeded } from './lessons';
export interface Neighbor {
  name: string;
  icon: string;
  place: string;
  taste: string;
  seal?: string;
}

export type BottleEdition = 1 | 2 | 3 | 4 | 5 | 6;

export interface Bottle {
  edition: BottleEdition;
  seal?: string;
  seed: number;
  key: string;
  neighbors: Neighbor[];
  answer: number;
  english: string;
  englishHint: string;
  pinyin: string;
  pinyinHint: string;
  replies: [string, string];
  arrival: string;
}

interface AnimalSpec {
  readonly name: string;
  readonly icon: string;
  readonly action: string;
}

interface CluePair {
  readonly text: string;
  readonly hint: string;
}

interface PlaceSpec {
  readonly name: string;
  readonly scenery: string;
  readonly clues: readonly CluePair[];
}

interface TasteSpec {
  readonly name: string;
  readonly measure: string;
  readonly verb: string;
  readonly clues: readonly CluePair[];
}

interface ReplyContext {
  readonly name: string;
  readonly place: string;
  readonly taste: string;
  readonly measure: string;
  readonly verb: string;
  readonly action: string;
  readonly scenery: string;
}

type TextBuilder = (ctx: ReplyContext) => string;

const ANIMALS: readonly AnimalSpec[] = [
  {
    name: '小狐狸',
    icon: '🦊',
    action: '摇着蓬松的大尾巴迎了出来',
  },
  {
    name: '小棕熊',
    icon: '🐻',
    action: '拍着毛茸茸的爪子笑眯了眼',
  },
  {
    name: '小兔子',
    icon: '🐰',
    action: '竖起长耳朵蹦蹦跳跳地迎上来',
  },
  {
    name: '小刺猬',
    icon: '🦔',
    action: '动了动圆圆的小鼻子开心点头',
  },
  {
    name: '小猫头鹰',
    icon: '🦉',
    action: '扑棱着暖暖的翅膀轻轻落到身旁',
  },
  {
    name: '小水獭',
    icon: '🦦',
    action: '拍着小手开心地转了个圈',
  },
  {
    name: '小企鹅',
    icon: '🐧',
    action: '摇摇摆摆地快步跑来挥手',
  },
  {
    name: '大熊猫',
    icon: '🐼',
    action: '挥着圆滚滚的爪子露出甜甜的笑',
  },
];

const PLACES: readonly PlaceSpec[] = [
  {
    name: '海边灯塔',
    scenery: '海风送来轻轻的浪声，塔灯在暮色里亮起暖光',
    clues: [
      {
        text: 'my tall lamp shines by the sea. boats wave back.',
        hint: '高高的灯照亮海面，路过的小船会轻轻挥手。',
      },
      {
        text: 'climb the round steps, watch the blue waves roll.',
        hint: '爬上转圈的台阶，能看见蓝蓝的海浪翻滚。',
      },
      {
        text: 'a warm beam guides ships home at night.',
        hint: '夜里有一束暖暖的光，指引小船平安回家。',
      },
      {
        text: 'sea wind sings outside. my bright light never sleeps.',
        hint: '海风在窗外轻轻唱，我明亮的灯光彻夜守望。',
      },
    ],
  },
  {
    name: '旧书屋',
    scenery: '木架间飘着淡淡的书香，窗台洒满金色的余晖',
    clues: [
      {
        text: 'tall shelves hold paper tales. the room smells warm.',
        hint: '高高的架子上摆满纸页故事，屋里闻起来暖暖的。',
      },
      {
        text: 'turn a quiet page, read by the yellow lamp.',
        hint: '在安静的暖黄台灯下，慢慢翻开一页页故事。',
      },
      {
        text: 'old stories sit in neat rows. come pick a tale.',
        hint: '一排排老故事整齐摆着，快来挑一本看看吧。',
      },
      {
        text: 'rain taps the glass, paper pages whisper soft.',
        hint: '小雨轻敲玻璃，厚厚的纸页在屋里轻轻沙沙响。',
      },
    ],
  },
  {
    name: '风车山坡',
    scenery: '山风推着大风车慢慢转动，草坡上开满小野花',
    clues: [
      {
        text: 'four wide sails spin in the wind. grass waves below.',
        hint: '四片宽大的叶片迎风转动，脚下的青草轻轻晃。',
      },
      {
        text: 'breeze turns the big wood wheel on the green slope.',
        hint: '微风吹动高处的大木轮，满眼都是绿绿的草地。',
      },
      {
        text: 'white clouds drift near, wide blades go round and round.',
        hint: '白云就在头顶飘过，大大的木翅膀一圈圈转个不停。',
      },
      {
        text: 'run up the grassy hill. feel the cool wind spin.',
        hint: '跑上长满青草的高坡，迎着凉凉的风看叶片飞转。',
      },
    ],
  },
  {
    name: '云杉树屋',
    scenery: '松针在微风里沙沙轻响，树影在木窗上摇晃',
    clues: [
      {
        text: 'climb a rope ladder up high. green leaves hide my door.',
        hint: '顺着绳梯爬到高处，绿油油的枝叶藏住了小门。',
      },
      {
        text: 'my little wood room rests in tall pine branches.',
        hint: '小小的木房间搭在高高的大松枝之间。',
      },
      {
        text: 'birds sing near my window, green needles sway soft.',
        hint: '小鸟在窗边轻轻唱歌，绿绿的松针随风摇晃。',
      },
      {
        text: 'sit high off the ground, listen to the forest breeze.',
        hint: '坐在离地很高的枝头小屋，听林间的微风吹过。',
      },
    ],
  },
  {
    name: '花瓣花房',
    scenery: '玻璃顶漏下柔柔的日光，满屋花香轻轻散开',
    clues: [
      {
        text: 'clear glass keeps the sun warm. bright buds open wide.',
        hint: '透亮的玻璃留住暖阳，五颜六色的花苞正盛开。',
      },
      {
        text: 'rows of clay pots sit inside, sweet roses bloom.',
        hint: '屋里摆着一排排小陶盆，香甜的玫瑰开得正旺。',
      },
      {
        text: 'warm rain taps the glass roof. pink petals glow.',
        hint: '细雨敲打透明屋顶，里面的粉红花朵亮晶晶。',
      },
      {
        text: 'bees peek at the sunny glass, spring stays all year.',
        hint: '小蜜蜂隔着阳光玻璃往里瞧，这里四季都像春天。',
      },
    ],
  },
  {
    name: '石桥码头',
    scenery: '水波在石桥下闪着碎光，小木船随着浪花轻晃',
    clues: [
      {
        text: 'little boats tie by stone steps. gulls rest on posts.',
        hint: '石台阶边拴着小木船，海鸥正停在木桩上歇脚。',
      },
      {
        text: 'walk past the curved stone arch, hear water lap wood.',
        hint: '走过弯弯的石拱，能听见水波轻轻拍打停船木板。',
      },
      {
        text: 'thick ropes hold tiny ferries. waves shine below.',
        hint: '粗绳子系着小小渡船，桥洞下的水波闪闪发光。',
      },
      {
        text: 'bells ring when boats come in, right beside the arch.',
        hint: '小船靠岸时铃声响起，就在那座弯弯的石拱旁。',
      },
    ],
  },
];

const TASTES: readonly TasteSpec[] = [
  {
    name: '蜂蜜松饼',
    measure: '份',
    verb: '吃',
    clues: [
      {
        text: 'wo zui ai chi ruan ruan de feng mi song bing',
        hint: '我最爱吃软软的蜂蜜松饼。',
      },
      {
        text: 'gang chu lu de feng mi song bing zhen xiang',
        hint: '刚出炉的蜂蜜松饼真香。',
      },
      {
        text: 'jin tian xiang fen xiang yi fen feng mi song bing',
        hint: '今天想分享一份蜂蜜松饼。',
      },
      {
        text: 're hu hu de feng mi song bing hao tian',
        hint: '热乎乎的蜂蜜松饼好甜。',
      },
    ],
  },
  {
    name: '草莓果酱',
    measure: '罐',
    verb: '尝',
    clues: [
      {
        text: 'wo zui ai tian tian de cao mei guo jiang',
        hint: '我最爱甜甜的草莓果酱。',
      },
      {
        text: 'tu shang hong hong de cao mei guo jiang zhen mei wei',
        hint: '涂上红红的草莓果酱真美味。',
      },
      {
        text: 'wan can xiang chang yi shao cao mei guo jiang',
        hint: '晚餐想尝一勺草莓果酱。',
      },
      {
        text: 'xin ao de cao mei guo jiang suan tian ke kou',
        hint: '新熬的草莓果酱酸甜可口。',
      },
    ],
  },
  {
    name: '海盐焦糖',
    measure: '包',
    verb: '尝',
    clues: [
      {
        text: 'wo zui xi huan xian tian de hai yan jiao tang',
        hint: '我最喜欢咸甜的海盐焦糖。',
      },
      {
        text: 'kou dai li cang zhe yi ke hai yan jiao tang',
        hint: '口袋里藏着一颗海盐焦糖。',
      },
      {
        text: 'man man hua kai de hai yan jiao tang hao xiang',
        hint: '慢慢化开的海盐焦糖好香。',
      },
      {
        text: 'song ni yi bao shan liang de hai yan jiao tang',
        hint: '送你一包闪亮的海盐焦糖。',
      },
    ],
  },
  {
    name: '热可可',
    measure: '杯',
    verb: '喝',
    clues: [
      {
        text: 'wo zui ai he nuan nuan de re ke ke',
        hint: '我最爱喝暖暖的热可可。',
      },
      {
        text: 'peng yi bei xiang nong de re ke ke zhen shu fu',
        hint: '捧一杯香浓的热可可真舒服。',
      },
      {
        text: 'wan shang lai yi bei tian tian de re ke ke',
        hint: '晚上来一杯甜甜的热可可。',
      },
      {
        text: 'zhe bei re ke ke piao zhe xiao mian hua tang',
        hint: '这杯热可可飘着小棉花糖。',
      },
    ],
  },
  {
    name: '桂花米糕',
    measure: '块',
    verb: '吃',
    clues: [
      {
        text: 'wo zui ai qing xiang de gui hua mi gao',
        hint: '我最爱清香的桂花米糕。',
      },
      {
        text: 'gang zheng hao de gui hua mi gao ruan nuo tian',
        hint: '刚蒸好的桂花米糕软糯甜。',
      },
      {
        text: 'qie yi kuai xiang tian de gui hua mi gao chang chang',
        hint: '切一块香甜的桂花米糕尝尝。',
      },
      {
        text: 'die zi li bai zhe liang kuai gui hua mi gao',
        hint: '碟子里摆着两块桂花米糕。',
      },
    ],
  },
  {
    name: '苹果派',
    measure: '块',
    verb: '吃',
    clues: [
      {
        text: 'wo zui ai su cui de ping guo pai',
        hint: '我最爱酥脆的苹果派。',
      },
      {
        text: 'kao xiang li piao chu ping guo pai de xiang wei',
        hint: '烤箱里飘出苹果派的香味。',
      },
      {
        text: 'xia wu cha lai yi kuai re ping guo pai',
        hint: '下午茶来一块热苹果派。',
      },
      {
        text: 'jin huang de ping guo pai yao yi kou zhen tian',
        hint: '金黄的苹果派咬一口真甜。',
      },
    ],
  },
];

const WARM_REPLIES: readonly TextBuilder[] = [
  ({ name, place, taste, measure }) => `${name}，我去${place}找你，带一${measure}${taste}！`,
  ({ name, place, taste }) => `${name}，愿${place}天天晴朗，送上${taste}。`,
  ({ name, place, taste, measure }) => `给${place}的${name}：留好一${measure}${taste}哦！`,
  ({ name, place, taste, verb }) => `${name}，到${place}歇歇吧，一起来${verb}${taste}。`,
  ({ name, place, taste }) => `亲爱的${name}，在${place}等你分享${taste}！`,
];

const PLAYFUL_REPLIES: readonly TextBuilder[] = [
  ({ name, place, taste }) => `${name}快招手，${place}的${taste}送到啦！`,
  ({ name, place, taste }) => `${name}，${place}飘来${taste}香，我顺着闻来啦！`,
  ({ name, place, taste, measure }) => `抓到啦${name}！快在${place}分我一${measure}${taste}！`,
  ({ name, place, taste }) => `${name}别藏啦，我带${taste}去${place}找你玩！`,
  ({ name, place, taste }) => `叮咚！${place}的${name}，你的${taste}签收吗？`,
];

const ARRIVALS: readonly TextBuilder[] = [
  ({ name, place, taste, action }) =>
    `漂流瓶平安送到${place}啦！${name}${action}，立刻端出刚备好的${taste}，邀你一起坐下慢慢分享。`,
  ({ name, place, taste, action, scenery }) =>
    `你把回信稳稳送到了${place}。${scenery}，${name}${action}，把香气扑鼻的${taste}分了你一半。`,
  ({ name, place, taste, verb, action }) =>
    `沿着线索找到${place}时，${name}${action}。你们边聊海上的奇遇，边一起${verb}着香甜的${taste}，笑声传得很远。`,
  ({ name, place, taste, action }) =>
    `漂流瓶信件准时抵达${place}，${name}${action}。这封被海水泡花的信终于找到主人，空气里满是${taste}的香气。`,
  ({ name, place, taste, verb, scenery }) =>
    `信封轻轻落进${name}手里，${place}顿时热闹起来。${scenery}，你们一边${verb}着${taste}，一边约定下次再写信。`,
];

function pickOne<T>(items: readonly T[], rng: () => number): T {
  const index = Math.floor(rng() * items.length);
  return items[index] as T;
}

function pickDistinct<T>(items: readonly T[], count: number, rng: () => number): T[] {
  const pool = items.slice();
  const selected: T[] = [];
  for (let i = 0; i < count; i++) {
    const pickIndex = i + Math.floor(rng() * (pool.length - i));
    const chosen = pool[pickIndex] as T;
    pool[pickIndex] = pool[i] as T;
    pool[i] = chosen;
    selected.push(chosen);
  }
  return selected;
}

function originalBottle(seed: number): Bottle {
  const normalizedSeed = seed >>> 0;
  const rng = seeded(normalizedSeed);

  const [winnerAnimal, placeOnlyAnimal, tasteOnlyAnimal] = pickDistinct(ANIMALS, 3, rng) as [
    AnimalSpec,
    AnimalSpec,
    AnimalSpec,
  ];
  const [targetPlace, otherPlace] = pickDistinct(PLACES, 2, rng) as [PlaceSpec, PlaceSpec];
  const [targetTaste, otherTaste] = pickDistinct(TASTES, 2, rng) as [TasteSpec, TasteSpec];

  const entries: Array<{ neighbor: Neighbor; isAnswer: boolean }> = [
    {
      neighbor: {
        name: winnerAnimal.name,
        icon: winnerAnimal.icon,
        place: targetPlace.name,
        taste: targetTaste.name,
      },
      isAnswer: true,
    },
    {
      neighbor: {
        name: placeOnlyAnimal.name,
        icon: placeOnlyAnimal.icon,
        place: targetPlace.name,
        taste: otherTaste.name,
      },
      isAnswer: false,
    },
    {
      neighbor: {
        name: tasteOnlyAnimal.name,
        icon: tasteOnlyAnimal.icon,
        place: otherPlace.name,
        taste: targetTaste.name,
      },
      isAnswer: false,
    },
  ];

  const shuffledEntries = pickDistinct(entries, entries.length, rng);
  const neighbors = shuffledEntries.map((entry) => entry.neighbor);
  const answer = shuffledEntries.findIndex((entry) => entry.isAnswer);

  const englishClue = pickOne(targetPlace.clues, rng);
  const pinyinClue = pickOne(targetTaste.clues, rng);

  const ctx: ReplyContext = {
    name: winnerAnimal.name,
    place: targetPlace.name,
    taste: targetTaste.name,
    measure: targetTaste.measure,
    verb: targetTaste.verb,
    action: winnerAnimal.action,
    scenery: targetPlace.scenery,
  };

  const warmReply = pickOne(WARM_REPLIES, rng)(ctx);
  const playfulReply = pickOne(PLAYFUL_REPLIES, rng)(ctx);
  const replies: [string, string] = [warmReply, playfulReply];
  const arrival = pickOne(ARRIVALS, rng)(ctx);

  const key = `${winnerAnimal.name}+${targetPlace.name}+${targetTaste.name}`;

  return {
    edition: 1,
    seed: normalizedSeed,
    key,
    neighbors,
    answer,
    english: englishClue.text,
    englishHint: englishClue.hint,
    pinyin: pinyinClue.text,
    pinyinHint: pinyinClue.hint,
    replies,
    arrival,
  };
}

// 第一版的种子仍用于恢复旧草稿和校验离线成绩。
export function makeBottle(seed: number, edition: BottleEdition = 3): Bottle {
  const base = originalBottle(seed);
  if (edition === 1) return base;
  if (edition === 4 || edition === 5) {
    const recipient = base.neighbors[base.answer]!;
    const place = [
      'the lighthouse',
      'the book house',
      'the windmill hill',
      'the tree house',
      'the flower house',
      'the stone pier',
    ][PLACES.findIndex((place) => place.name === recipient.place)];
    const taste = [
      'feng mi song bing',
      'cao mei guo jiang',
      'hai yan jiao tang',
      're ke ke',
      'gui hua mi gao',
      'ping guo pai',
    ][TASTES.findIndex((taste) => taste.name === recipient.taste)];
    return {
      ...base,
      edition,
      english: edition === 4 ? `send this to ${place}` : base.english,
      pinyin: edition === 4 ? `wo xi huan ${taste}` : base.pinyin,
      englishHint: edition === 4 ? recipient.place : base.englishHint,
      pinyinHint: edition === 4 ? recipient.taste : base.pinyinHint,
      replies: ['', ''],
    };
  }
  const rng = seeded(base.seed ^ 0x4d41494c);
  const [a, b] = pickDistinct('23456789'.split(''), 2, rng);
  const prefix = pickOne(['NW', 'SE', 'BX', 'QF', 'JP', 'MK'], rng);
  const seal = `${prefix}-${a}${b}`,
    oldSeal = `${prefix}-${b}${a}`;
  const winner = base.neighbors[base.answer]!;
  const decoy = pickOne(
    ANIMALS.filter((n) => !base.neighbors.some((v) => v.name === n.name)),
    rng,
  );
  const neighbors = [
    ...base.neighbors.map((n) => ({ ...n, seal })),
    { name: decoy.name, icon: decoy.icon, place: winner.place, taste: winner.taste, seal: oldSeal },
  ];
  const shuffled = pickDistinct(neighbors, 4, rng);
  const time = pickOne(['07:45', '09:25', '12:35', '16:50', '18:15'], rng);
  const addr = base.english.replace(
    /(^|[.] )([a-z])/g,
    (_, start: string, c: string) => start + c.toUpperCase(),
  );
  const note = pickOne(
    [
      `At ${time}, the tide turned. Cross out ${oldSeal} in the log; the blue stamp reads "${seal}".`,
      `At ${time}, a wave washed the ink away. Keep parcel ${seal}; send ${oldSeal} back to the dock.`,
      `Before ${time}, check both tags: ${oldSeal} was yesterday's delivery. Today's seal is ${seal}!`,
    ],
    rng,
  );
  const instruction = pickOne(
    [
      'Copy the address before the next boat sails.',
      'Put the letter in the dry pocket of your mailbag.',
      'Check the address again before you ring the bell.',
    ],
    rng,
  );
  const tasks = [
    [
      '请在涨潮以前核对封签，再把点心交给收件人。',
      'qing zai zhang chao yi qian he dui feng qian zai ba dian xin jiao gei shou jian ren',
    ],
    [
      '船长已经收起跳板，请沿着石阶把信送到门口。',
      'chuan zhang yi jing shou qi tiao ban qing yan zhe shi jie ba xin song dao men kou',
    ],
    [
      '请仔细检查包裹上的编号，回来时带上签好的回执。',
      'qing zi xi jian cha bao guo shang de bian hao hui lai shi dai shang qian hao de hui zhi',
    ],
  ] as const;
  const [hanzi, pinyin] = pickOne(tasks, rng);
  const warm = pickOne(
    [
      '潮水差点把信封上的名字冲走。我对照了船长的航海日志，把两个颠倒的数字重新核对了一遍。请收好这份生日邀请，我们在码头等你的回音。',
      '开船前，我发现两张封签上的数字顺序不同。幸好灯光还亮着，我沿着地址找到了你。请在回执上盖个章，让等信的小八也放心吧！',
    ],
    rng,
  );
  const playful = pickOne(
    [
      '一只海鸥抢着当邮差，却把编号念反了！我请它再仔细看一眼，它扑扑翅膀，认出了正确的封签。你猜，它想用什么来换一口点心？',
      '风把两张标签吹成了一对双胞胎，连小八都差点投错门！我逐字检查了地址和编号，终于赶上这场生日会。可以给我的邮袋也盖个蛋糕印吗？',
    ],
    rng,
  );
  const advanced: Bottle = {
    ...base,
    edition,
    seal,
    neighbors: shuffled,
    answer: shuffled.findIndex((n) => n.name === winner.name),
    english: `${note} ${addr} ${instruction}`,
    pinyin: `${base.pinyin} ${pinyin}`,
    pinyinHint: base.pinyinHint + hanzi,
    replies: [base.replies[0] + warm, base.replies[1] + playful],
  };
  return edition === 3 || edition === 6 ? { ...extendVoyage(advanced, rng), edition } : advanced;
}

export function freshBottle(recent: readonly string[], edition: BottleEdition = 3): Bottle {
  const avoid = new Set(recent.slice(0, 6));
  let seed = crypto.getRandomValues(new Uint32Array(1))[0]!;
  let bottle = makeBottle(seed, edition);
  while (avoid.has(bottle.key)) bottle = makeBottle(++seed, edition);
  return bottle;
}

// 当前回信模板用到的字，供孩子在中文输入法中找字。
export const replySounds: Readonly<Record<string, string>> = {
  一: 'yi',
  上: 'shang',
  书: 'shu',
  云: 'yun',
  享: 'xiang',
  亲: 'qin',
  份: 'fen',
  企: 'qi',
  你: 'ni',
  兔: 'tu',
  分: 'fen',
  别: 'bie',
  到: 'dao',
  刺: 'ci',
  包: 'bao',
  去: 'qu',
  叮: 'ding',
  可: 'ke',
  吃: 'chi',
  吗: 'ma',
  吧: 'ba',
  咚: 'dong',
  哦: 'o',
  啦: 'la',
  喝: 'he',
  在: 'zai',
  块: 'kuai',
  坡: 'po',
  塔: 'ta',
  天: 'tian',
  头: 'tou',
  好: 'hao',
  子: 'zi',
  小: 'xiao',
  尝: 'chang',
  屋: 'wu',
  山: 'shan',
  带: 'dai',
  快: 'kuai',
  愿: 'yuan',
  我: 'wo',
  房: 'fang',
  手: 'shou',
  找: 'zhao',
  抓: 'zhua',
  招: 'zhao',
  收: 'shou',
  旧: 'jiu',
  晴: 'qing',
  朗: 'lang',
  杉: 'shan',
  来: 'lai',
  杯: 'bei',
  松: 'song',
  果: 'guo',
  树: 'shu',
  桂: 'gui',
  桥: 'qiao',
  棕: 'zong',
  歇: 'xie',
  水: 'shui',
  派: 'pai',
  海: 'hai',
  灯: 'deng',
  热: 're',
  焦: 'jiao',
  熊: 'xiong',
  爱: 'ai',
  狐: 'hu',
  狸: 'li',
  猫: 'mao',
  猬: 'wei',
  獭: 'ta',
  玩: 'wan',
  瓣: 'ban',
  留: 'liu',
  的: 'de',
  盐: 'yan',
  着: 'zhe',
  石: 'shi',
  码: 'ma',
  等: 'deng',
  签: 'qian',
  米: 'mi',
  糕: 'gao',
  糖: 'tang',
  给: 'gei',
  罐: 'guan',
  花: 'hua',
  苹: 'ping',
  草: 'cao',
  莓: 'mei',
  藏: 'cang',
  蜂: 'feng',
  蜜: 'mi',
  起: 'qi',
  车: 'che',
  边: 'bian',
  送: 'song',
  酱: 'jiang',
  闻: 'wen',
  顺: 'shun',
  风: 'feng',
  飘: 'piao',
  饼: 'bing',
  香: 'xiang',
  鹅: 'e',
  大: 'da',
  鹰: 'ying',
  不: 'bu',
  两: 'liang',
  个: 'ge',
  么: 'me',
  也: 'ye',
  了: 'le',
  于: 'yu',
  亮: 'liang',
  什: 'shen',
  仔: 'zi',
  以: 'yi',
  们: 'men',
  会: 'hui',
  信: 'xin',
  倒: 'dao',
  光: 'guang',
  八: 'ba',
  再: 'zai',
  冲: 'chong',
  出: 'chu',
  前: 'qian',
  印: 'yin',
  却: 'que',
  双: 'shuang',
  反: 'fan',
  发: 'fa',
  口: 'kou',
  只: 'zhi',
  号: 'hao',
  同: 'tong',
  名: 'ming',
  吹: 'chui',
  和: 'he',
  回: 'hui',
  地: 'di',
  场: 'chang',
  址: 'zhi',
  字: 'zi',
  它: 'ta',
  对: 'dui',
  封: 'feng',
  差: 'cha',
  幸: 'xing',
  序: 'xu',
  开: 'kai',
  张: 'zhang',
  当: 'dang',
  心: 'xin',
  志: 'zhi',
  念: 'nian',
  想: 'xiang',
  成: 'cheng',
  扑: 'pu',
  执: 'zhi',
  把: 'ba',
  投: 'tou',
  抢: 'qiang',
  换: 'huan',
  放: 'fang',
  数: 'shu',
  新: 'xin',
  日: 'ri',
  查: 'cha',
  标: 'biao',
  核: 'he',
  检: 'jian',
  正: 'zheng',
  沿: 'yan',
  潮: 'chao',
  点: 'dian',
  照: 'zhao',
  猜: 'cai',
  现: 'xian',
  生: 'sheng',
  用: 'yong',
  盖: 'gai',
  看: 'kan',
  眼: 'yan',
  确: 'que',
  章: 'zhang',
  细: 'xi',
  终: 'zhong',
  编: 'bian',
  翅: 'chi',
  胎: 'tai',
  胞: 'bao',
  膀: 'bang',
  航: 'hang',
  船: 'chuan',
  蛋: 'dan',
  袋: 'dai',
  认: 'ren',
  让: 'rang',
  请: 'qing',
  走: 'zou',
  赶: 'gan',
  还: 'hai',
  这: 'zhe',
  连: 'lian',
  逐: 'zhu',
  遍: 'bian',
  邀: 'yao',
  邮: 'you',
  都: 'dou',
  重: 'chong',
  错: 'cuo',
  长: 'zhang',
  门: 'men',
  音: 'yin',
  颠: 'dian',
  鸥: 'ou',
  三: 'san',
  下: 'xia',
  丝: 'si',
  乱: 'luan',
  事: 'shi',
  交: 'jiao',
  人: 'ren',
  今: 'jin',
  似: 'si',
  位: 'wei',
  住: 'zhu',
  便: 'bian',
  候: 'hou',
  停: 'ting',
  儿: 'er',
  先: 'xian',
  写: 'xie',
  准: 'zhun',
  函: 'han',
  刚: 'gang',
  半: 'ban',
  压: 'ya',
  又: 'you',
  友: 'you',
  合: 'he',
  后: 'hou',
  向: 'xiang',
  听: 'ting',
  告: 'gao',
  味: 'wei',
  响: 'xiang',
  哪: 'na',
  喊: 'han',
  喜: 'xi',
  图: 'tu',
  圈: 'quan',
  壳: 'ke',
  处: 'chu',
  备: 'bei',
  夹: 'jia',
  如: 'ru',
  定: 'ding',
  容: 'rong',
  少: 'shao',
  就: 'jiu',
  尾: 'wei',
  局: 'ju',
  层: 'ceng',
  居: 'ju',
  岛: 'dao',
  岸: 'an',
  平: 'ping',
  弯: 'wan',
  得: 'de',
  怎: 'zen',
  才: 'cai',
  折: 'zhe',
  抵: 'di',
  拆: 'chai',
  拣: 'jian',
  拿: 'na',
  按: 'an',
  捡: 'jian',
  排: 'pai',
  摇: 'yao',
  摊: 'tan',
  故: 'gu',
  散: 'san',
  方: 'fang',
  既: 'ji',
  早: 'zao',
  时: 'shi',
  易: 'yi',
  是: 'shi',
  晃: 'huang',
  景: 'jing',
  最: 'zui',
  有: 'you',
  朋: 'peng',
  本: 'ben',
  条: 'tiao',
  板: 'ban',
  枚: 'mei',
  样: 'yang',
  格: 'ge',
  桌: 'zhuo',
  楚: 'chu',
  次: 'ci',
  欢: 'huan',
  段: 'duan',
  每: 'mei',
  比: 'bi',
  沉: 'chen',
  沙: 'sha',
  注: 'zhu',
  流: 'liu',
  浅: 'qian',
  浮: 'fu',
  添: 'tian',
  清: 'qing',
  渔: 'yu',
  滩: 'tan',
  漂: 'piao',
  牢: 'lao',
  瓶: 'ping',
  甸: 'dian',
  画: 'hua',
  相: 'xiang',
  知: 'zhi',
  移: 'yi',
  程: 'cheng',
  空: 'kong',
  窗: 'chuang',
  笼: 'long',
  簿: 'bu',
  系: 'xi',
  索: 'suo',
  线: 'xian',
  经: 'jing',
  结: 'jie',
  网: 'wang',
  肩: 'jian',
  背: 'bei',
  能: 'neng',
  舱: 'cang',
  色: 'se',
  落: 'luo',
  薄: 'bao',
  蜡: 'la',
  行: 'xing',
  被: 'bei',
  要: 'yao',
  见: 'jian',
  解: 'jie',
  言: 'yan',
  记: 'ji',
  诉: 'su',
  读: 'du',
  贝: 'bei',
  趁: 'chen',
  跑: 'pao',
  路: 'lu',
  跳: 'tiao',
  踏: 'ta',
  达: 'da',
  过: 'guo',
  进: 'jin',
  远: 'yuan',
  追: 'zhui',
  退: 'tui',
  适: 'shi',
  递: 'di',
  途: 'tu',
  道: 'dao',
  那: 'na',
  邻: 'lin',
  里: 'li',
  金: 'jin',
  铃: 'ling',
  防: 'fang',
  阵: 'zhen',
  隔: 'ge',
  雨: 'yu',
  雾: 'wu',
  靠: 'kao',
  面: 'mian',
  项: 'xiang',
};
