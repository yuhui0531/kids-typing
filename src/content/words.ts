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
