// 素材库（纯数据）。课程和加练都从这里按"已学过的键"筛选。

/** 常用拼音词（音节间用空格），孩子打出来能读懂。优先使用。 */
export const PINYIN_WORDS: readonly string[] = `
ma ma|ba ba|ge ge|jie jie|di di|mei mei|ye ye|nai nai|lao lao|lao ye|shu shu|a yi
ni hao|xie xie|zai jian|dui bu qi|mei guan xi|hao de|ke yi|bu yao|wo ai ni|ni hao ma
lao shi|tong xue|peng you|xue xiao|ban ji|shu bao|ke ben|qian bi|xiang pi|zuo ye
xiao gou|xiao mao|xiao niao|xiao yu|da xiang|lao hu|hou zi|tu zi|xiong mao|ma yi|hu die|qing wa
tai yang|yue liang|xing xing|tian kong|bai yun|xia yu|xia xue|da feng|cao di|hua hua|shu ye|da hai
shui guo|ping guo|xi gua|cao mei|pu tao|xiang jiao|dan gao|mian bao|ji dan|niu nai|mi fan|jiao zi
fei ji|huo che|qi che|lun chuan|zi xing che|ma lu|gong yuan|jia li|fang jian|chuang hu|men kou
lan qiu|zu qiu|wan ju|ji mu|hua hua|chang ge|tiao wu|you xi|kan shu|xie zi|da zi|shang ke
he shui|chi fan|shui jiao|qi chuang|xi shou|shua ya|kai xin|gao xing|hao kan|hao chi|da jia|yi qi
hong se|huang se|lan se|lv se|bai se|hei se|yi er san|shi jian|jin tian|ming tian|zao shang|wan shang
`
  .trim()
  .split(/\||\n/)
  .map((w) => w.trim())
  .filter((w) => w && !w.includes('v')); // ü/v 属于 P1（U8-1）

/** 普通话拼音音节（不含 ü/v 音节） */
export const PINYIN_SYLLABLES: readonly string[] = `
a ai an ang ao
ba bai ban bang bao bei ben beng bi bian biao bie bin bing bo bu
pa pai pan pang pao pei pen peng pi pian piao pie pin ping po pou pu
ma mai man mang mao me mei men meng mi mian miao mie min ming miu mo mou mu
fa fan fang fei fen feng fo fou fu
da dai dan dang dao de dei den deng di dian diao die ding diu dong dou du duan dui dun duo
ta tai tan tang tao te teng ti tian tiao tie ting tong tou tu tuan tui tun tuo
na nai nan nang nao ne nei nen neng ni nian niang niao nie nin ning niu nong nou nu nuan nuo
la lai lan lang lao le lei leng li lia lian liang liao lie lin ling liu long lou lu luan lun luo
ga gai gan gang gao ge gei gen geng gong gou gu gua guai guan guang gui gun guo
ka kai kan kang kao ke ken keng kong kou ku kua kuai kuan kuang kui kun kuo
ha hai han hang hao he hei hen heng hong hou hu hua huai huan huang hui hun huo
ji jia jian jiang jiao jie jin jing jiong jiu ju juan jue jun
qi qia qian qiang qiao qie qin qing qiong qiu qu quan que qun
xi xia xian xiang xiao xie xin xing xiong xiu xu xuan xue xun
zha zhai zhan zhang zhao zhe zhei zhen zheng zhi zhong zhou zhu zhua zhuai zhuan zhuang zhui zhun zhuo
cha chai chan chang chao che chen cheng chi chong chou chu chua chuai chuan chuang chui chun chuo
sha shai shan shang shao she shei shen sheng shi shou shu shua shuai shuan shuang shui shun shuo
ran rang rao re ren reng ri rong rou ru ruan rui run ruo
za zai zan zang zao ze zei zen zeng zi zong zou zu zuan zui zun zuo
ca cai can cang cao ce cen ceng ci cong cou cu cuan cui cun cuo
sa sai san sang sao se sen seng si song sou su suan sui sun suo
ya yan yang yao ye yi yin ying yo yong you yu yuan yue yun
wa wai wan wang wei wen weng wo wu
e ei en eng er o ou
`
  .trim()
  .split(/\s+/);

/** 英文简单词（辅助素材） */
export const ENGLISH_WORDS: readonly string[] = `
a dad sad ask lad has gas glad flag add all fall hall half salad lash dash flask
jag jak lass sash gall shall hash
red fish tree see the he she we her his it is if in sit fit hit kit lit tea eat feet
read dear deer fire fur hurt rug sun us up just jug duke tie yes yet try toy
two wet wow owl old toe too woo row tow two pig pie pet put quit quiet top pot
cat box moon cow cake coke ice nice cup cut van vet move mom men man map
bus bed big bag bat bee ban not nut net new now no on one name nine
fox six mix box zoo zip zero size lazy
day way say may play away happy funny sunny bunny kite like bike
`
  .trim()
  .split(/\s+/);

// ---------- U8–U10：拼音、英语、中文（每次上课随机抽） ----------

/** 中文素材里的一个词：汉字 + 拼音（音节间空格；ü 写成 v）；标点没有拼音 */
export interface ImeWord {
  hanzi: string;
  pinyin: string;
}

/** "妈妈 ma ma|。" → 词表 */
export const imeWords = (s: string): ImeWord[] =>
  s.split('|').map((w) => {
    const [hanzi = '', ...py] = w.trim().split(/\s+/);
    return { hanzi, pinyin: py.join(' ') };
  });

const list = (s: string) =>
  s
    .trim()
    .split(/\s*\|\s*|\n/)
    .filter(Boolean);

export const CN_CHARS =
  imeWords(`大 da|小 xiao|人 ren|口 kou|手 shou|上 shang|下 xia|天 tian|山 shan|水 shui|日 ri|月 yue
|火 huo|木 mu|土 tu|田 tian|花 hua|草 cao|鸟 niao|鱼 yu|马 ma|牛 niu|羊 yang|猫 mao|狗 gou|书 shu|笔 bi|米 mi
|门 men|家 jia|我 wo|你 ni|他 ta|好 hao|爱 ai|笑 xiao|吃 chi|喝 he|看 kan|走 zou|跑 pao|飞 fei|红 hong|白 bai
|一 yi|二 er|三 san|四 si|五 wu|六 liu|七 qi|八 ba|九 jiu|十 shi`);

export const CN_WORDS =
  imeWords(`妈妈 ma ma|爸爸 ba ba|哥哥 ge ge|姐姐 jie jie|弟弟 di di|妹妹 mei mei|爷爷 ye ye
|奶奶 nai nai|老师 lao shi|同学 tong xue|朋友 peng you|学校 xue xiao|你好 ni hao|谢谢 xie xie|再见 zai jian
|太阳 tai yang|月亮 yue liang|星星 xing xing|白云 bai yun|下雨 xia yu|下雪 xia xue|苹果 ping guo|西瓜 xi gua
|香蕉 xiang jiao|葡萄 pu tao|草莓 cao mei|面包 mian bao|鸡蛋 ji dan|牛奶 niu nai|米饭 mi fan|饺子 jiao zi
|小狗 xiao gou|小猫 xiao mao|小鸟 xiao niao|老虎 lao hu|猴子 hou zi|兔子 tu zi|熊猫 xiong mao|蝴蝶 hu die
|飞机 fei ji|火车 huo che|汽车 qi che|公园 gong yuan|书包 shu bao|铅笔 qian bi|作业 zuo ye|唱歌 chang ge
|跳舞 tiao wu|游戏 you xi|开心 kai xin|红色 hong se|蓝色 lan se|今天 jin tian|明天 ming tian|早上 zao shang
|晚上 wan shang`);

export const CN_LONG =
  imeWords(`好朋友 hao peng you|动物园 dong wu yuan|图书馆 tu shu guan|幼儿园 you er yuan
|大熊猫 da xiong mao|小白兔 xiao bai tu|长颈鹿 chang jing lu|向日葵 xiang ri kui|冰淇淋 bing qi lin
|西红柿 xi hong shi|消防车 xiao fang che|早上好 zao shang hao|对不起 dui bu qi|没关系 mei guan xi
|生日快乐 sheng ri kuai le|新年快乐 xin nian kuai le|春夏秋冬 chun xia qiu dong|红绿灯 hong lv deng
|小朋友 xiao peng you|大家好 da jia hao|五颜六色 wu yan liu se|星期天 xing qi tian|游乐场 you le chang`);

/** 中文短句，每句一行 */
export const CN_SENTENCES: readonly ImeWord[][] = `
我 wo|爱 ai|妈妈 ma ma|。
今天 jin tian|天气 tian qi|很 hen|好 hao|。
我们 wo men|一起 yi qi|上学 shang xue|。
小猫 xiao mao|在 zai|草地 cao di|上 shang|玩 wan|。
太阳 tai yang|出来 chu lai|了 le|。
花儿 hua er|笑 xiao|了 le|。
我 wo|喜欢 xi huan|吃 chi|苹果 ping guo|。
爸爸 ba ba|在 zai|看 kan|书 shu|。
小鸟 xiao niao|在 zai|天上 tian shang|飞 fei|。
你 ni|好 hao|吗 ma|？
我们 wo men|去 qu|公园 gong yuan|吧 ba|！
妹妹 mei mei|会 hui|唱歌 chang ge|。
老师 lao shi|早上 zao shang|好 hao|！
下雨 xia yu|了 le|，|带 dai|上 shang|伞 san|。
我 wo|有 you|一 yi|只 zhi|小狗 xiao gou|。
月亮 yue liang|弯弯 wan wan|的 de|。
哥哥 ge ge|在 zai|踢 ti|足球 zu qiu|。
奶奶 nai nai|做 zuo|的 de|饺子 jiao zi|真 zhen|好吃 hao chi|。
我 wo|每天 mei tian|都 dou|刷牙 shua ya|。
春天 chun tian|来 lai|了 le|，|小草 xiao cao|绿 lv|了 le|。
谢谢 xie xie|你 ni|，|我的 wo de|好朋友 hao peng you|！
我 wo|今年 jin nian|八 ba|岁 sui|。
西瓜 xi gua|又 you|大 da|又 you|甜 tian|。
`
  .trim()
  .split('\n')
  .map(imeWords);

/** 拼音：zh ch sh 开头的音节、前后鼻音音节、ü 用 v 打的音节和词 */
export const PY_ZCS = PINYIN_SYLLABLES.filter((s) => /^(zh|ch|sh)/.test(s));
export const PY_NASAL = PINYIN_SYLLABLES.filter((s) => /n$|ng$/.test(s));
export const PY_V = list(
  'lv | lve | nv | nve | lvse | nvhai | lvxing | nver | lvdou | nvshi | lvcha | lvye | lvshi | hong lv deng',
);
/** 拼音词连着打：nihao、xiongmao */
export const PY_WORDS = [...CN_WORDS, ...CN_LONG].map((w) => w.pinyin.replaceAll(' ', ''));
const PUNCT_ASCII: Record<string, string> = { '，': ',', '。': '.', '？': '?', '！': '!' };
/** 拼音句子：wo ai mama. */
export const PY_SENTENCES = CN_SENTENCES.map((s) =>
  s
    .map((w) => (w.pinyin ? ' ' + w.pinyin.replaceAll(' ', '') : (PUNCT_ASCII[w.hanzi] ?? '')))
    .join('')
    .trim(),
);

export const EN_ANIMALS = list(
  'cat | dog | pig | cow | duck | fish | bird | lion | tiger | panda | monkey | rabbit | horse | sheep | bear | frog | hen | fox | zebra | koala | snake | mouse | goat | whale',
);
export const EN_COLORS_NUMBERS = list(
  'red | blue | green | yellow | pink | black | white | orange | purple | brown | one | two | three | four | five | six | seven | eight | nine | ten',
);
export const EN_THINGS = list(
  'apple | banana | egg | milk | cake | rice | bread | juice | water | candy | book | pen | bag | desk | chair | ball | kite | car | bus | bike | door | bed | cup',
);
export const EN_PHRASES =
  list(`a red apple | a big bear | my pink bag | two little cats | a cup of milk
| three green frogs | a happy dog | my new bike | a yellow duck | five blue balls | a hot day | go to school
| play with me | in the park | on the desk | good night | thank you | see you | happy birthday | a funny monkey`);
export const EN_SENTENCES =
  list(`I like apples. | I have a cat. | The sun is hot. | My bag is pink. | Look at the bird!
| Let's go to the park. | I can run fast. | It's a sunny day. | Do you like milk? | Yes, I do. | What color is it?
| It is red. | How old are you? | I'm 8. | Good morning, Miss Li! | The dog is under the bed. | We play with a ball.
| I love my mom. | Happy birthday to you! | Can you see the moon? | My dad has a blue car. | Where is my pen?
| It's on the desk. | The monkey eats a banana.`);

/** 英语雨：单词和中文意思 */
export const EN_DICT: readonly [string, string][] = `
cat 猫|dog 狗|pig 猪|cow 奶牛|duck 鸭子|fish 鱼|bird 鸟|lion 狮子|tiger 老虎|panda 熊猫|monkey 猴子
|rabbit 兔子|horse 马|bear 熊|frog 青蛙|red 红色|blue 蓝色|green 绿色|yellow 黄色|pink 粉色|black 黑色
|white 白色|one 一|two 二|three 三|four 四|five 五|six 六|seven 七|eight 八|nine 九|ten 十|apple 苹果
|banana 香蕉|egg 鸡蛋|milk 牛奶|cake 蛋糕|book 书|pen 笔|bag 书包|ball 球|kite 风筝|car 汽车|bike 自行车
|sun 太阳|moon 月亮|water 水`
  .trim()
  .split(/\s*\|\s*|\n\|/)
  .map((p) => p.trim().split(' ') as [string, string]);
