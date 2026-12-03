// 一趟送信分为装船、途中和交接。各站独立抽一段，顺序固定，线索始终取自同一封信。
import type { Bottle } from './bottle';
import type { Rng } from './lessons';

const logbook = [
  [
    'The night crew left two bags on the wooden steps. Count the brass clips, tuck the letters under the oilcloth, and write your name on the first empty line.',
    'Three lanterns swing above the sorting table. Match each ribbon to its parcel, close the small brass buckle, and carry the blue mailbag down to the boat.',
    'A gust of wind lifted the corner of the sailing chart. Smooth the paper with both hands, mark the shallow water in pencil, and keep the red buoy on your left.',
  ],
  [
    'Halfway across the bay, the bell rang twice. A fishing boat was pulling in a heavy net. We waited for the yellow float to pass before crossing its wake.',
    'Beyond the breakwater a sudden shower hid the shore. The pilot slowed the engine, wiped the salt from the glass, and followed the sound of the harbour bell.',
    'Near the narrow channel, a gull dropped a silver button onto the deck. We put it in the lost property box and steered carefully past the rocks.',
  ],
  [
    'When you reach the landing, ask the keeper to read the seal aloud. If the tags disagree, open the logbook and check each letter and digit before you sign.',
    'Keep the receipt until the customer has checked the contents. Fold it along the dotted line, slip it into your jacket pocket, and take it back to the post office.',
    'Tie the boat with a square knot. Carry the parcel up the steps, find the matching address, and ask the recipient to stamp the last square on the delivery slip.',
  ],
] as const;

const dictation = [
  [
    [
      '出发之前把防水布铺在桌上，将邀请函和点心券分别装进干燥的信封。',
      'chu fa zhi qian ba fang shui bu pu zai zhuo shang jiang yao qing han he dian xin quan fen bie zhuang jin gan zao de xin feng',
    ],
    [
      '清晨的分拣室里还亮着灯，请把所有写着同一地址的包裹整齐放在窗边。',
      'qing chen de fen jian shi li hai liang zhe deng qing ba suo you xie zhe tong yi di zhi de bao guo zheng qi fang zai chuang bian',
    ],
    [
      '检查邮袋两边的搭扣，再用铅笔记下出发时间，把容易淋湿的信封收好。',
      'jian cha you dai liang bian de da kou zai yong qian bi ji xia chu fa shi jian ba rong yi lin shi de xin feng shou hao',
    ],
  ],
  [
    [
      '海风吹得帆布轻轻作响，经过浅滩时记得放慢速度，别惊动岸边的白鹭。',
      'hai feng chui de fan bu qing qing zuo xiang jing guo qian tan shi ji de fang man su du bie jing dong an bian de bai lu',
    ],
    [
      '穿过弯曲的水道以后，请留意右手边的浮标，看到木桥就向岸上的邮差挥手。',
      'chuan guo wan qu de shui dao yi hou qing liu yi you shou bian de fu biao kan dao mu qiao jiu xiang an shang de you chai hui shou',
    ],
    [
      '如果途中遇到阵雨，先把邮袋移到船舱里面，等视线清楚以后再继续前进。',
      'ru guo tu zhong yu dao zhen yu xian ba you dai yi dao chuan cang li mian deng shi xian qing chu yi hou zai ji xu qian jin',
    ],
  ],
  [
    [
      '靠岸以后请先问候收件人，听清对方说的口味，再逐位核实封签上的编号。',
      'kao an yi hou qing xian wen hou shou jian ren ting qing dui fang shuo de kou wei zai zhu wei he shi feng qian shang de bian hao',
    ],
    [
      '交接的时候别着急，请收件人读出地址和编号，确认无误才能在回执上盖章。',
      'jiao jie de shi hou bie zhao ji qing shou jian ren du chu di zhi he bian hao que ren wu wu cai neng zai hui zhi shang gai zhang',
    ],
    [
      '最后把签好的回执放进内袋，回到邮局再摊开登记簿，告诉小八这封信送到了哪里。',
      'zui hou ba qian hao de hui zhi fang jin nei dai hui dao you ju zai tan kai deng ji bu gao su xiao ba zhe feng xin song dao le na li',
    ],
  ],
] as const;

const letters = [
  [
    '今天出发的时候，码头还笼着一层薄雾。小八把信交给我，又递来一张折过三次的航线图。我把图摊平，认清了方向，才把沉甸甸的邮袋背到肩上。',
    '你一定想知道这封信是怎样上船的。清早，分拣桌上的丝带被海风吹散了。我按地址把信封排好，把你的邀请函放进防水夹层，还系上了一个牢牢的结。',
    '邮局门口的风铃刚响，我就赶到了码头。船长让我先数清袋里的信，再检查封口的蜡印。我把每一项都记进了小本子，这才放心地踏上摇晃的跳板。',
  ],
  [
    '半路上，一阵细雨追着船尾跑来。我们把邮袋移进船舱，隔着小窗看雨点落在海面上。等远处的灯光重新清楚起来，我才拿出日志，仔细比对那两张相似的标签。',
    '经过浅滩时，一条渔船正在收网，金色的浮标排成了一条弯弯的线。我们停船等了一会儿。我趁这个空当重新读了一遍地址，把最容易看错的两个数字圈了起来。',
    '快靠岸时，我听见有人在岸上喊邮差，差一点就把信递了过去。幸好我又看了一眼便签：住处相同的邻居也可能喜欢不同的点心，少看一条线索都不行。',
  ],
  [
    '回程时，我想把今天的发现写进邮局的留言簿。下次如果你也来当邮差，记得先读地址，再核口味，最后逐位检查封签。等你写好回信，就让下一只漂流瓶把故事送回来吧！',
    '请你在回执的空格里画一个小小的记号，我要带回去给小八看。等潮水退了，我们可以一起到沙滩上捡贝壳，用最漂亮的那一枚压住地图，让海风再也吹不乱它。',
    '等你拆开信，能不能也告诉我，岛上哪一段路最适合看落日？我准备给航线图添一条小注解。以后经过这里的邮差，既能把每封信送准，也能记住沿途的好风景。',
  ],
] as const;

export function extendVoyage(b: Bottle, rng: Rng): Bottle {
  const choose = <T>(items: readonly T[]): T => items[Math.floor(rng() * items.length)]!;
  const notes = dictation.map((station) => choose<readonly [string, string]>(station));
  const neighbor = b.neighbors[b.answer]!;
  return {
    ...b,
    edition: 3,
    english: [
      choose<string>(logbook[0]),
      b.english,
      choose<string>(logbook[1]),
      choose<string>(logbook[2]),
    ].join(' '),
    pinyin: [b.pinyin, ...notes.map((note) => note[1])].join(' '),
    pinyinHint: [b.pinyinHint, ...notes.map((note) => note[0])].join(''),
    replies: b.replies.map((opening) =>
      [
        opening,
        choose<string>(letters[0]),
        choose<string>(letters[1]),
        `抵达${neighbor.place}时，我终于确认，喜欢${neighbor.taste}的${neighbor.name}就是我要找的朋友。`,
        choose<string>(letters[2]),
      ].join(''),
    ) as [string, string],
  };
}
