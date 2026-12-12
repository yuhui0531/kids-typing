// 海岛闯关 v2。与 v1 共用岛屿、关名和提示，单独保存新航线的完整题面。by AI.Coding
import { tracks } from './content';

// 前四岛先走键位路线，空格只用于标记节拍。先出港，换一种指法组合，再倒序返航。
// 返程用对侧手指敲镜像位置。这样同一条路左右手都练到，星灯礁也能保持逐键换手。
const left = 'qwertasdfgzxcvb';
const right = 'poiuy;lkjh/.,mn';

function drills(...routes: [out: string, crossing: string][]) {
  return routes.map(([out, crossing]) => {
    const path = out.replaceAll(' ', '');
    const back = [...path]
      .reverse()
      .map((key) => right[left.indexOf(key)] ?? left[right.indexOf(key)])
      .join('');
    return path + crossing.replaceAll(' ', '') + back;
  });
}

const easy = [
  // 晴帆港。先换节拍，再增加手指，最后把每一对接到整排上。
  drills(
    [
      'fjfj jffj fjjf jfjf jffj fjfj',
      'ffjj fjjf jfjf jffj ffjj fjfj jjff fjjf jffj jjff jfjj ffjf jfjf',
    ],
    [
      'jfjfjf jffj jfjj ffjj fjjf jjff jfjf',
      'jjff jfjj fjff jfjf ffjj jffj fjfj jfjj ffjf jfjf jjff jf',
    ],
    [
      'dkdkdk kddk kdkk ddkk dkkd kkdd kdkd dk',
      'ddkk kdkk dkkd jfkd djkf ddkj fkdj dkfj kdkd fkjd kfjk djfd',
    ],
    [
      'fjdkfjdk jfkd kdjf dkfj fjjf dkkd fdkj jkdf fjdk',
      'fdjk jkfd fkjd djkf fjkd kjfd dfjk fjjf dkkd kdjf fdjk',
    ],
    [
      'slslsl lssl slls llss slsl ssll lssl lsls',
      'slld dkss llks lsdk jfls sdkl lsjf jfsl sljf sldk ksld',
    ],
    [
      'dksldksl kdls dlks sdkl kl sd sldk dslk ksld',
      'ds kl sd lk ks dl sd kl fdjk sjfl dsjk slfj dkls sldk sdkl ldks',
    ],
    [
      'a;a;a; ;aa; a;;a aa;; ;a;a ;;aa a;;a ;aa; a;a;',
      'asdf jkl; a;s l a;ls ;aa; sa;l a;sl a;dk a;fj ;la s a;;a fjdk sla;',
    ],
    [
      'fjdksla; ;alskdjf asdf jkl; fdsa ;lkj fjdk sla; dksl a;fj fjdksla;',
      'asdf ;lkj a;sl dkfj fdsa jkl; dksl a;fj',
    ],
    [
      'fgfjhj jhjfgf fgfj jhjf gfhj fjgh jhfg fhjg fgfjhj',
      'fgfj hjgf ghfj jhfg fjgh fghj ghgf hjfj ghfj fgfj',
    ],
    [
      'jhjfgfjhj hjgf jhfg jhjf gfgh hghj fjhg ghfj fgf jhj jhjfgf',
      'fjhj gfgh fgfh jhgf gfjj hfgj fgfj hjgh fhjg',
    ],
    [
      'asdfjkl; ;lkjfdsa asdf ;lkj fdsa jkl; a;sldkfj fjdksla; asdfjkl;',
      'asdf ghjk l;fj dksl a;fg hjjf ghas dfjk l;gh fj',
    ],
    [
      'a;sldkfjghfj fgfjhj asdf jkl; gfhj a;sl dkfj ;lkj fdsa fjgh jhfg a;sldkfj ghfj',
      'fdsa ;lkj a;gh fjdk slgh fj',
    ],
  ),
  // 极光湾。上排的两条食指路径交织，再把三组新键接入回程。
  drills(
    ['frfjuj jujfrf rufu jrfj frfj ujfr fuju', 'rjfu urfj frju fujr ujfr rufj ufrj rjuf frfj ujfj'],
    [
      'ftfjyj jyjftf tyfj fjty tfyj fyjt ftfj yjfy',
      'tfjy tyfj jyft ftjy yjft fyjt ftjy tjfy ytfj ftjy',
    ],
    [
      'rufjtyfj urjf ytfj rtuy fyjt urty frju ftjy rufj',
      'rtyu fujr ftjy frft jyju ruft juyf tyfj urty fujr',
    ],
    [
      'frftfjujyj rutf jyfu tyur fjru fjty jujfrf ftfjyj rutfj',
      'ftrf jyuj ru fj ty fj frju ftjy rutf yujf tj',
    ],
    [
      'dedkik kikded eidi dkek ikde diek edik deki dedkik',
      'frde juik eirk udef edik deki ekdi rfuj',
    ],
    [
      'swslol lolsws wosl owls solw lwso wlos swol lswo swslol',
      'swde loki wslo owsl dkei wski eoid weso',
    ],
    [
      'ewdsiokl we sd oi lk deki swlo ewid okls weio dskl weso dikl',
      'ewro dfjk wiou sdkl woei rufj ewsi odk l',
    ],
    [
      'eidkwosl rufj tyfj ewdsiokl swslol dedkik frftfjujyj woie lskd ruyt fj',
      'frju ftjy dedk iksw slol woei rufj',
    ],
    [
      'aqa;p; ;p;aqa qp a; pq ;a qa;p p;qa aqp; ;pqa qaap ;;pa q;a;p;',
      'aq;p qpwo asp; q;pa wqop sqa;',
    ],
    [
      'qap;swlo aqsw ;plo qwop as;l qap; owls swol ;paq wqpo sal; aqs wlop;',
      'qa;p swlo pwqo qaws p;ol aqsw ;plo',
    ],
    [
      'qpwoeiruty poiuytrewq qw as we sd er df rt ff yu jj ui jk io kl op l; qpwoeiruty',
      'qrup wtyo eifr juop qwoe',
    ],
    [
      'qwertyuiopfj qpwoeiruty aqa;p; swslol dedkik frftfjujyj woei dkls qwertyuiopfj',
      'qasw delo ikju fj',
    ],
  ),
  // 橘子洲。下排三枚标点逐个加入，标点本身也要练回位。
  drills(
    ['fvfjmj jmjfvf vmfj mvjf vfjm mjfv fvmj jfvm', 'vfjm vjfm mvvf jmvm fjvm vfmj jmfv vfmj fj'],
    ['fbfjnj jnjfbf bnfj nbjf bfjn njfb fbnj jfbn fbfj', 'bfnj bnjf bnvm jnfb vmbn njbf mnvb jfbn'],
    [
      'vmbnfj nbmvjf vbmn jfnm fbnj fvmj bvnm fjbn vmmv bnnb',
      'vfbf jmjn mvbn vmbn fbnj fjvm bvnm jn',
    ],
    [
      'fvfbfjmjnj vmbnfj jnjfbf jmjfvf bvnm jnfb fmjv bnfj vbmnjf',
      'fvjm fbjn vmbn bvmn fbnj vfmj fj',
    ],
    ['dcdk,k k,kdcd c,dk ,ckd cdk, k,dc d,kc ,kcd dck, dcdk,k', 'fvjm dc,k cv,m dck, ,ckd mfjv'],
    [
      'sxsl.l l.lsxs x.sl .xls sxl. l.sx s.lx .lsx sx.l xsl. sxsl.l',
      'sxl. dck, xc., slx. ,kcd dslk',
    ],
    [
      'cxds,.kl xcsd .,lk dcdk,k sxsl.l cdks xl,. xcsd ,kl. cx,. dskl cxds,.kl',
      'c,x. dksl x.c, sdkl',
    ],
    [
      'c,x.dksl vmbnfj dcdk,k sxsl.l cxds,.kl fvfbfjmjnj x.c, sldk vmbn dck, sxl. fj',
      'fvjm fbjn dc k, sx l.',
    ],
    [
      'aza;/; ;/;aza z/a; /z;a za;/ /;za az/; ;/za zaaz /;;/ aza; /;az a;/;',
      'az;/ z/a; x.c, sxl. dck, az;/',
    ],
    [
      'z/x.c, /z.x,c azsx ;/l. zxc ,./ a;sldk zx.c/, z/x.c, sxl. dck, az;/ z/x.c,',
      'az;/ sxl. dck, z/x. c,az',
    ],
    [
      'zxcvbnm,./ /.,mnbvcxz azsx dcfv jnkm l.;/ z/x.c, vmbn fvfjmj fbfjnj zxcvbnm,./',
      'a;z/ x.c, vmbn',
    ],
    [
      'z/x.c,vmbnfj az;/ sx l. dc k, fv jm fb jn zxcvbnm,./ /.,mnbvcxz c,x.dksl z/x.c,vmbnfj',
      'az;/ sxl. dk',
    ],
  ),
  // 星灯礁。每拍换一次手，逐渐拉大两次落键之间的跨度。
  drills(
    [
      'jfjf jg jg hf hf jg hf jf hg jg hf jg jf',
      'hg jf jg hf jfhg jghf hfjg jghg jfhf hfhg jfjg hfjg hg jf',
    ],
    ['rjfu rufj fjru furj rjru fjfu rurj fufj rjfu', 'fjru rurj rufu furj fjru fufu rjfu rufj'],
    [
      'vjfm vmfj fjvm fmvj vjvm fjfm vmvj fmfj vjfm vj',
      'rjvm furj rmfu vufm vjru fjvm rjfm vufj fjvm',
    ],
    [
      'rjvufmfu rjfu vjfm rufj vmfj rjvm vjru fufm rmvu furj fmvj fj',
      'rufj vjfm furj rmvu rjvm fufm fj',
    ],
    [
      'ekdi eidk dkei diek ekei dkdi eiek didk ekdi eidi dk',
      'eidk rjfu vjfm ekdi eifj dkru divm fj',
    ],
    [
      'wlso wlso wosl slwo sowl wlwo slso wowl sosl wlso woso sl',
      'ekdi wlso sldk woei wo ei so wl',
    ],
    [
      'q;apz; qp a; zp q; ap z; qpa; zpq; a;zp q;ap z;q; zp ap q;apz;',
      'q;ap z;ap zpwo eiqp a;sl dkfj q;ap z;qp',
    ],
    [
      'qpeiwosldk q;apz; ekdi wlso rjfu vjfm qpwoei rufj sldk a;zp qpeiwosldk',
      'q;ap z;qp wo ei dk sl rjfu vjfm fj',
    ],
    [
      'bnvubnfu bnvj fuvj vmbu fnbj bufm vjbn fuvm bnbu vnvm fjbn vufj',
      'vmbn fubj bnvj fuvm bnfj fuvm',
    ],
    [
      'ghbntyfj ghty bnfj ruvm fugh tjby ghvn bmtu ghtj bntj vugm fj ghbntyfj',
      'ghbn tyfj vmbn ghty rufj bnfj',
    ],
    [
      'ciekslxofj eic k sl xo fj ci ek sl xo fj ckeixlso dkci ekxo slfj ciekslxofj',
      'cixo sldk eifj ciek slxo fj',
    ],
    [
      'qpwoeirutyghfj a;sldkfj bnvubnfu ghbntyfj ciekslxofj q;apz; qpwoeirutyghfj',
      'qpwo ei ru ty gh bn vm fj',
    ],
  ),
  // 樱花汀。沿着相近的词尾换字，再把猫、帽子和鱼串成一封信。
  [
    'sun fun run morning sun yellow sun warm sun run for fun run in the sun a little rabbit runs to the river a sunny day by the water',
    'bee see tree a little bee a tall tree a bee in a tree we see a bee by the river we see three bees fly over the pale pink cherry trees',
    'red bed fed red pencil red desk red book a red flower in a flower bed a red bird in a tree the red bird has a letter for the little bee',
    'a red sun a yellow bee a cherry tree run to the river run for fun we see the sun rise over the trees three little bees fly into the light',
    'cat sat mat a cat on a mat a cat in the sun the little cat sat on a mat by the window a letter came for the cat in the early morning',
    'hat cat bat a cat in a hat a bat in a hat the wind blows the hat off the cat a little brown bat in a tall tree sees the red hat fly by',
    'red hat blue hat one bright red hat for a cat one blue hat for a bat the little bee has a yellow hat with a red flower and two green leaves',
    'a cat in a hat sat on a mat a bee in a tree saw the red hat the hat flew up and over the river a bat took it back to the cat on the yellow mat',
    'fish dish wish a fish in a dish a wish for a fish the little fish blows a bubble the bubble floats up and turns into a tiny boat',
    'blue fish blue sea blue sky a blue fish swims past a red boat a bird drops a blue stamp on the boat the stamp has a fish on it too',
    'a big fish a little fish a big fish with a little blue bag the bag is full of letters for the cat and the bat and the bees in the tree',
    'a big blue fish in the sun a letter for the cat in a red hat from a little bee a picture of the quiet river and a blue stamp on the back of the card',
  ],
  // 恐龙岛。用数字分组展示规律，先读一组，再用同一个规律走更长的路线。
  [
    '123 132 213 231 312 321 112233 113322 221133 223311 331122 332211 12321 13231 21312 23132 31213 32123 121323 232131 313212',
    '12345 23451 34512 45123 51234 123 234 345 1234 2345 13524 24135 11223 22334 33445 12123 23234 34345 13243 24354 12345 54321',
    '54321 43215 32154 21543 15432 543 432 321 5432 4321 53142 42531 55443 44332 33221 54543 43432 32321 54321 12345 54321 12321 543',
    '123454321 12321 23432 34543 12345 54321 1122334455 5544332211 121 232 343 454 1234321 2345432 123454321 543212345 123454321 154321',
    '67890 78906 89067 90678 06789 678 789 890 6789 7890 09876 9876 876 76 6677889900 0099887766 6789876 7890987 67890 09876',
    '112233 223344 334455 445566 556677 667788 778899 889900 009988 998877 887766 776655 665544 554433 443322 332211 112233445566',
    '67678989 6767 7878 8989 9090 6789 9876 89896767 69697878 60607979 76768787 98980909 68796879 79807980 678909876 67678989 7878',
    '1234567890 0987654321 112233 445566 778899 00 67678989 12321 45654 7890987 1029384756 0192837465 11223344556677889900 1234567890 0987654321',
    '13579 13 35 57 79 135 357 579 97531 13579 35791 57913 79135 91357 1133557799 9977553311 13531 35753 57975 135797531 97531',
    '02468 02 24 46 68 024 246 468 86420 02468 24680 46802 68024 80246 0022446688 8866442200 02420 24642 46864 024686420 86420 02468',
    '12213443 5665 7887 9009 1331 2442 3553 4664 5775 6886 7997 8008 123321 234432 345543 456654 567765 678876 789987 890098 135797531 024686420',
    '1357902468 9753186420 12213443 56657887 9009 123454321 678909876 1133557799 0022446688 135797531 024686420 1029384756 1234567890 1357902468 0123456789',
  ],
  // 甜筒湾。店员和客人轮流说话，练习清单、点单、句号和逗号。
  [
    'yum. hot buns. sweet buns. fresh bread. the little shop is open. the first bun looks like a rabbit with two long ears. yum.',
    'jam on toast. red jam in a jar. pink jam in a pot. spread a little strawberry jam on the warm bread. look at the pink rabbit now.',
    'milk in a cup. bread and milk for two. a river of milk runs down the table. the little cat runs over to help us clean up the mess.',
    'jam, milk. two buns, please. jam on toast and a cup of milk. one sweet bun for the cat, one hot bun for the rabbit. yum. breakfast is ready.',
    'cake for you. cake for me. a big cake for us. the cake smells like butter and sugar. one little slice is missing from the middle.',
    'a pie. a red apple. an apple pie for the shop. the baker cuts a tiny star in the top. a little cloud of steam comes through the star.',
    'cake, pie and jam. a slice of cake, a slice of pie. two small plates and two little forks. put a spoon of jam on the side of each plate.',
    'a pie, please. one apple pie and one slice of chocolate cake, please. here you go. the small box is for the pie, the large one is for the cake.',
    'ice in a cup. ice in a glass. no ice in my milk, please. three cubes of ice slide into the orange juice with a little splash today.',
    'ice cream in a cup. pink ice cream on a cone. one scoop for me, two scoops for you. the top scoop looks like a tiny pink moon at sunset.',
    'milk, please. one cup for me, one for you. let us share the pie. cut it into four equal pieces. two pieces for you and two pieces for me.',
    'cake, please. apple pie, ice cream and jam. two cups of milk, too. yum. the cat and the rabbit bring in a cake shaped like a ship. happy birthday.',
  ],
  // 火箭港。把单复数、坐标和倒计时写进太空猫的航行记录。
  [
    'hi, base. this is ship 1. over. hi, ship 1. we can hear you. send a message to the crew. the little space cats are ready to fly.',
    '3210 go. 3 lights, 2 cats, 1 rocket. the engines start and the rocket goes up. the houses look small and the town looks like a map.',
    'star light, star bright. one star in sight. a second star blinks below the first. the cats take out a map and mark the two bright dots.',
    '3 stars in a row. 2 stars below. hi, base. we see 5 stars. the first 3 are blue and the last 2 are yellow. the cats draw a big star on the map.',
    'moon dust. moon rocks. a little flag on the moon. the cats take one small step and one big jump. four tiny paws leave prints in the dust.',
    'car 2 is red. car 1 is blue. both cars land on the moon. the red car has a camera on top. the blue car has a green box for the moon rocks.',
    'cat 7 has a map. cat 8 has a hat. the cats ride in car 2. a big rock blocks the road. cat 7 looks at the map and finds a new way around it.',
    '2 cats, 1 car. cat 7 has a map of the moon. cat 8 sees 3 stars above us. car 2 rolls past a rock and takes a photo of the flags in the moon dust.',
    'beep, beep. a call from base. cat 7, send a sign. beep. the radio is working. cat 8 sends three little beeps back to the ship.',
    'x 12, y 34. one star on the map. x 34, y 12. two stars now. move right to x 40, then up to y 20. mark a bright blue star right there.',
    '5 stars, 1 bag. 2 cats, 1 car. the bag is full. it is time to go home. cat 7 packs the map. cat 8 puts the bag of paper stars in the ship.',
    '3, 2, 1, go. beep, beep. ship 1 calling base. 2 cats and 5 stars are home. the crew opens the bag and hangs the paper stars above the radio tonight.',
  ],
  // 暮色书屿。文具清单变成歌词和一场小小的音乐会。
  [
    'book bag book shop a new book a little book about the sea a big book about the stars a blue book with a small sailboat on the cover',
    'ink pen black ink blue ink in a pot red ink in a bottle a little drop of ink on the paper a tiny blue dot on the end of my nose today',
    'pen and paper a red pen a blue pen for you draw a boat with a bright red sail draw a wave with the blue pen add a little fish below the boat',
    'pen and book a blue pen and black ink a new book in a book bag a boat on the cover a little fish on the first page a secret map on the last page',
    'page 1 is blank. page 2 has a little star. page 3 has a silver moon. on the next page a tiny boat is sailing across a sea of ink.',
    'a note on a page. a note on a card. a note for you. one note is music and the other is a message. read the card and play the note.',
    'sing a song. sing it soft and low. sing it with me now. the song is about a little boat that sails across the sky and lands on the moon.',
    'song and note. a song on page 1. a note on page 2. sing with me. the stars are the notes and the moon is the drum. the boat is our stage tonight.',
    'piano keys. black and white. play a tune on the piano. start with one hand and then try the other. a little cat watches the keys move.',
    'soft rain. soft music. a soft song for a little sleepy cat. the rain falls on the roof. the cat curls up on the rug and closes its eyes.',
    'music in the air. music on the page. the books sing with us. a quiet sound comes from the shelf. the little blue book is humming our tune.',
    'piano music in the shop. a soft song on the last page. good night, little cat. the piano falls silent. the boat is back on the cover of the blue book.',
  ],
  // 月桂花园。相似的拼写，一个是月亮发光，一个是种子生长。
  [
    'a moon in the sky. a moon in the pond. a little frog on a leaf looks at the water. it sees a round moon under its little green feet.',
    'a star is up. it glows. the moon glows too. a cloud moves across the night sky. the star is gone for a moment and then it comes back.',
    'we look up. a frog looks up. we see a tiny star. the frog jumps off the leaf and into the water. the little star shakes in the blue pond.',
    'the moon glows. we look up. two frogs look down at the pond. one frog jumps in. the moon breaks into little pieces and then becomes round again.',
    'a seed in my hand. a seed in a little pot. we cover it with soil. we put the pot by the window and wait for the first green leaf.',
    'it rains. the soil is wet. the seed has a drink. tiny drops of rain run down the window. a big drop lands on the edge of the clay pot.',
    'it grows. a green tip shows. the moon glows above it. each day the stem gets a little taller. each night we look for another tiny leaf.',
    'the seed grows. it rains. a green leaf opens as the moon glows above us. the little frog climbs out of the pond and sits in the shade of the new leaf.',
    'two leaves on a stem. one leaf is big. one leaf is small. a tiny red bug climbs up the stem and takes a nap under the big green leaf.',
    'trees sway. leaves dance. the wind sings a soft song at dusk. the frog sings along. the red bug wakes up and taps its feet on the leaf.',
    'roses bloom. a red rose opens first. a white rose opens up next. a little bee flies from flower to flower before the evening sun goes down.',
    'we see roses. two leaves sway. the moon glows on the pond. a frog sings. a red bug dances on a green leaf. our little garden party has finally begun now.',
  ],
  // 疾风湾。固定车号，记录同一辆车从签到到完赛的五圈。
  [
    'car 1, car 2, car 3. pick a car. the first car is red. the next car is blue. the last car is green with two bright yellow stripes.',
    '07 17 27 37 47 57 67 77 87 97. car 07 is ours. paint a zero and a seven on the door. put the same number on the other side of the car.',
    '4 wheels on 1 car. 8 wheels on 2 cars. the team lines up 3 cars in the large garage. count the wheels again. there are 12 wheels in all.',
    'car 07 ready. 4 wheels, 2 lights, 1 flag. car 07 is on the track. car 17 is behind us. car 27 is right beside us. the race is about to start.',
    'red, wait. green, go. go, car 07, go. the team waves a flag. three little cars race along the shore and past the first yellow sign.',
    'lap 1. turn 1, turn 2. car 07 is on the way. a yellow boat sails beside the track. the driver can see it again after the second turn.',
    'lap 2, lap 3. two turns per lap. 6 turns in 3 laps. car 17 is close behind. the crowd cheers as the three cars pass the yellow boat again.',
    'car 07, lap 4. the flag is green. go past turn 1 and turn 2. pit ahead. the team has 4 fresh tires in a row. just one more lap after the pit stop.',
    'pit stop. 4 new tires. 2 in front and 2 at the back. the team takes the old tires off and puts the new ones on. car 07 is almost ready.',
    '5 4 3 2 1. check 4 tires. check 2 lights. all set. go, car 07. the team waves us back onto the track. the other cars are just ahead of us.',
    'last lap. lap 5 of 5. one bend to go. the finish line is in sight. car 07 and car 17 race side by side past the final sign on the yellow wall.',
    'car 07, 5 laps. 2 turns per lap, 10 turns in all. a big cheer for team 07. the drivers park all 3 cars by the sea and wave to the crew on the yellow boat.',
  ],
  // 机甲坞。灯号、左右和分数读数，最后合成一条码头救援路线。
  [
    'bot 1, bot 2. hi, bot 1. bot 2 is on. a tiny robot rolls into the room. it has two little wheels, two arms and a big green button.',
    'led 1 on. led 1 off. led 1 on. left eye on. the little robot blinks at us. we blink back. the green light flashes once and stays on.',
    'led 2 on. led 1 on. 2 lights, 2 eyes. look up. look down. the little robot sees a small boat in the water and a long rope on the dock.',
    'bot 1, led 2. bot 2, led 1. blink left, blink right. both eyes on. bot 1 can see the rope. bot 2 can see the boat. send a signal to the team.',
    'l/r left/right. arm l up. arm r up. both arms down. lift the rope with the left arm. wave at the little boat with the right arm.',
    '1/4 full. 1 light on. 3 lights off. plug in bot 1 now. the robot waits by the wooden dock. the next green light comes on. 2/4 full.',
    '3/4 full. 3 lights on, 1 light off. just one more to go. bot 2 brings a little red cart and loads the rope into the back of the cart.',
    'bot 1, 4/4. led 1 on, led 2 on. arms l/r up. bot 1 is ready to help. bot 2 has the rope. both robots roll down the ramp and onto the wooden dock.',
    'go 2 steps. stop at box 0. go 2 more. stop at box 1. look at the numbers again. box 0 is empty. box 1 holds a little red rescue ring.',
    'r; go 3; stop. turn right at the red light. go 3 steps. pick up the life ring. carry it to the boat and wait for the next light signal.',
    'l; go 1; stop. turn left at the blue light. go 1 step. wave. tie the rope to the ring. roll the ring down the ramp to the little blue boat.',
    'r; go 2; l; go 3. lift the rope. pull the little boat in. bot 1, lights off. bot 2, arms down. the crew is back on the dock. all safe. good work, team.',
  ],
];

// 英文统一用小写，分号和逗号按英文键位敲击。
const advanced = [
  // 晴帆港。先分成左右手的节拍，再用基准排单词，最后接上港口航海日志。
  [
    'fj jf fj jf fjfj jfjf ffjj jjff fjjf jffj fjff jfjj fjfjf jfjfj jfjffj fjfjjf fjjffj jffjjf ffjfjf jjfjfj fj jf fj fjjf jf jffj jjff fjfj jjffj ffjjf',
    'dk kd fj jf dkkd kddk ddf jjk fdkj jkdf fdk kdj fkj jdf djfk kfjd jkfd dfjk fdkj jkdf fd jk dk fj jf kd kj df jk fd fk dj jfkd fjdk dkfj kdjf fdjk fjkd jdkf',
    'sl ls dk kd ssll llss lsls slsl sdkl lkds fjdk sldk slfj dsfj klfj sdjf lkjf dfjk sdkl fjsl lsdj sfjl ldsk dlks kjfd dsfl jksl sdkl fjjf fds jkl sdklsd lkfdjk fjdkls',
    'a; ;a sl ls a;;a ;aa; as l; ;l sa a;sldkfj fjdksla; asdf jkl; ;lkj fdsa fjdk sla; fjjf dkkd slls a;;a dfjk sl;a kl; asd fdsa jkl; a; sldk fjdk alsk djf; a;sldkfj asdf;lkj a;fj dkls',
    'fgf jhj gh hg fjgh ghfj ghhg hgg hgh fgfh jhjg fgf jhj ghjf hgfj gfhj ghjk asdfghjkl; fjdk slgh fgf dfd jhj klk gfg hjh flag half glad glass hall slash flash',
    'fall ask glad dad lad sad add all hall half flask salad glass dash flags halls falls asks adds a salad a flask a glass a hall half a glass all fall ask dad a glad lad',
    'flag flash dash a flag a flash a dash half a glass a glass flask a silk flag a dash of salt a flash of light a flag on a ship the flag drops as a flash of light fills the sky.',
    'dock deck sail sea. a flag hangs above the dock. a flash of light falls on the deck. ask the captain to check the glass in the lamp. a gust of wind lifts the sail and we head out to sea.',
    'the sails are full of wind. a gull glides over the deck. the captain asks us to fold the flag and check the glass on the lamp. the old ship slides away from the dock.',
    'hold the rope tight as the wind shifts. the small flag at the top of the mast tells us which way the wind is blowing. watch the flag and let the sail fill with air again.',
    'a light flashes at sea. the first flash is short and the next one lasts longer. our guide checks the number of flashes on a chart. the light marks the safe way into the bay.',
    'we sail past the lighthouse. the sails are full and a red flag flies above the deck. hold the rope tight as we turn toward the dock. a light flashes at sea. our first night on the water has just begun.',
  ],
  // 极光湾。先在上排找词，再把它们写进一封极地来信。
  [
    'we you our. we write to you from our quiet town. our new school is near the port. you can see the water from the top floor. we hope you will come here too.',
    'quiet poet. a quiet poet lives near our port. every winter he puts on a warm coat and walks up to the top of the hill. he writes about the view on a piece of paper.',
    'try it out. pick a word from the poem and write it at the top of your page. put two more words under it. write one short line about winter using the three words you picked.',
    'upper route. we take the upper route to the tower where the quiet poet writes. we try to write a poem too. try it out. pick three words about winter and put them together in your own way.',
    'type it out. keep the poem next to your keyboard. type one line at a time. check every word before you print it. put the paper up where everyone can see it.',
    'write to us. tell us about the weather in your town. tell us if your winters are dry. here the water turns to ice and we wear two pairs of socks to keep our toes warm.',
    'open your eyes and watch the top of the tower. when the light goes out, wait for your eyes to get used to the night. you will see more stars than you thought were up there.',
    'up on the roof of the tower, we write a new poem. open your eyes and look up. put what you see into words. type it out when you get home and write to us. we will put your poem next to ours.',
    'a ribbon of light appears above the hills. it is green at first, then purple at the edges. we follow its path with our eyes until it fades into the dark blue sky.',
    'snow settles on the pines. the tops of the trees turn white. every time a bird takes off, a little pile of snow drops from a branch and lands on the roof of our tent.',
    'your voice echoes over the ice. you hear the last word twice. we clap our hands and wait for the sound to come back. the poet tries to catch the rhythm with a few quiet words.',
    'the lights ripple across the sky. a ribbon of light turns from green to purple. snow settles on the pines. up on the roof, we read our winter poem to the quiet poet and send the last line to you.',
  ],
  // 橘子洲。下排的 B、N、M 与 V、C、X、Z 藏在一张野餐清单里。
  [
    'box bag van. pack the box, zip up the bag and move them to the van. the box is for oranges. the bag holds a map, a camera and a blue blanket for our picnic.',
    'vine flower blossom branch. a thick vine climbs over the fence. a tiny yellow flower grows near the bottom. beyond the fence, orange blossoms cover the branches of six trees.',
    'buzz around the bench and zoom over the box. six busy bees move from one blossom to the next. one bee lands on the zip of my bag. we wait for it to move before we open the bag.',
    'mix six nuts with a few bits of dried fruit. put the mix in a small box and the box in a bag. leave the bag in the van until noon. the bees still buzz around the blossoms by the picnic bench.',
    'unpack the jam and open the box of bread. the jam is made from oranges grown on this island. a tiny piece of orange peel sticks to the spoon as we move it across the bread.',
    'a fresh breeze moves through the orange grove. the branches bend above us. six orange blossoms land on the blanket and one falls into my cup. the picnic smells like a garden.',
    'move the basket from the van to the bench. be careful with the bottles of lemon juice. the blue one has a loose cap. a drop on the blanket leaves a mark that looks like a little moon.',
    'mix lemon and mint in a glass of cold water. unpack the jam and move the basket into the shade. a fresh breeze brings the smell of orange blossoms to the bench. even the bees seem to enjoy our picnic.',
    'pick a ripe orange. turn it gently and put it in the basket. give each orange enough space so it does not get crushed. once the basket is full, take it back to the bench.',
    'come sit next to me. the view from this wooden bench is amazing. beyond the orange trees, a narrow path runs down to a cove. six fishing boats are coming back across the bay.',
    'bees buzz among the blossoms. a small green van moves down the path below us. the driver waves from the window. we close the picnic basket, fold the blanket and run down to meet her.',
    'six boxes of oranges fill the van. we pack the empty basket and the blue blanket in the back. a fresh breeze carries the smell of mint and lemon through the window as we head home from our picnic by the bay.',
  ],
  // 星灯礁。练习左右手传递，再读一段星空观测日记。
  [
    'go for it. the first step onto the rocks is a big one. take a breath and give your friend a hand. a little higher up, the view of the bay is worth the climb.',
    'sing a song as we walk along the shore. take turns singing one line each. when we get to the end of the song, stop and listen to the sound of waves against the rocks.',
    'a starry sky is the perfect roof for a night on the beach. turn off the lamps and give your eyes time to adjust. look for a bright star just above the hill on the other side of the bay.',
    'wish upon a star. take a friend up to the top of the hill, sing a song and watch the lights go out in the town below. under a starry sky, each of you can pick a different star and make a quiet wish.',
    'look up at night through an empty paper tube. see how many stars fit inside the circle. count them slowly, then point the tube in a new direction and count again.',
    'turn on the light just long enough to find the red pencil. we are going to draw a map of the night sky. use a big dot for a bright star and a little dot for a faint one.',
    'join all the dots with thin lines. my map looks like a boat with a high sail. my friend sees a bird in flight. the stars stay in the same places, but we see two different pictures.',
    'stars in the water. look up at night and draw what you see. join all the dots to make a picture. now look down at the water. our boat is sailing upside down, and the bird seems to be diving into the sea.',
    'wait for the moonrise. a pale glow appears behind the hills. one by one, the rocks around us begin to cast long shadows. the map is bright enough to read without a lamp.',
    'the bay reflects the moon. a fish jumps out of the water and the round shape turns into a trail of silver dots. the dots slowly come together again as the waves die away.',
    'we use the stars to find north. our guide shows us a bright point above the hill. we turn the map until the arrow at the top points the same way and find the path back to the boat.',
    'a shooting star crosses the sky. the bay reflects the moon. we use the stars to find north and follow the path back down to the shore. before we leave, we add one last line to the map to show where the star went.',
  ],
  // 樱花汀。让沿河的一次散步变成寄给朋友的春日故事。
  [
    'a warm wind blows in from the river. the last of the snow is gone. on our way to school we stop to look at the tiny green buds on the old tree by the bridge.',
    'pink petals cover the path along the river. some float on the water and some stick to our shoes. a little dog runs through the pile and comes out with a pink nose.',
    'after the rain, the sun comes out. every drop of water on the branches catches the light. a bicycle goes past us and leaves two thin lines in the wet petals on the path.',
    'spring is here. a warm wind shakes the branches after the rain. pink petals spin across the path and land on our school bags. we take the long way home so we can walk under the trees again.',
    'walk by the river. start at the wooden bridge and follow the narrow path to the stone steps. look for a tree with a low branch that reaches out over the water.',
    'a bud opens slowly. we visit the same branch each morning to see what has changed. by the end of the week a small green bud has turned into a flower with five pink petals.',
    'draw a cherry tree. start with the trunk, add a few branches and leave room for the flowers. use the tip of the brush for each petal and a little yellow dot for the center.',
    'the wind lifts our kite. from the stone steps it looks like a flower on a long stem. we walk by the river until the string is almost gone. then we sit under the cherry tree and draw the kite above it.',
    'a petal lands on my sleeve. it has a small cut in the middle, like the top of a heart. we slip it into a letter for a friend who moved away before the trees began to bloom.',
    'meet me by the wooden bridge. bring a pencil and your favorite notebook. we can take turns drawing the boats that pass below us and write a few lines about the people on board.',
    'save a flower between two pages. close the book and put it under a stack of heavy books. when the flower is dry, place it on a strip of paper to make a special bookmark for our friend.',
    'we take a photo under the blossoms. the wind lifts our kite and a petal lands on my sleeve. at home we put the photo, the bookmark and our drawings in a large envelope. a little piece of spring is on its way.',
  ],
  // 恐龙岛。门票、编号和读数共同解开博物馆里的线索。
  [
    '2 day passes and 1 map, please. the museum opens at 9 and closes at 5. our first tour starts in hall 3. we have 20 minutes to find the stairs and read the map.',
    '12 steps up. turn left at the model of a flying reptile. go past 3 blue doors and look for the number 4 on the wall. a long line of footprints leads into the first room.',
    '3 toe prints point toward a glass case. each mark is longer than my hand. we count 6 sets of muddy prints on the floor and sketch the last one on page 2 of our notebooks.',
    '4 rock layers form a striped wall in hall 3. follow the footprints for 12 steps up the ramp to the model. the 3 toe prints we drew match a track in layer 2. we mark the spot on our map.',
    'fossil no. 56 is a tiny leaf in a piece of dark rock. its label says it was found near the river in 1998. the thin lines on the leaf are easy to see under a bright light.',
    '7 eggs in a nest. the model shows 4 eggs on one side and 3 on the other. two shells have cracks near the top. we draw the nest from above and mark each crack with a small cross.',
    '8 ribs and 9 teeth are missing from the puzzle. we find the ribs in drawer 2 and the teeth in drawer 3. once the 17 pieces are in place, the outline of a dinosaur appears on the board.',
    'box 10 holds 23 bones. box 11 holds 8 ribs and 9 teeth. that makes 40 pieces to label before lunch. we finish the last label and go back to draw the 7 eggs in a nest beside the model of the dinosaur.',
    'the track is 40 cm long. a smaller track next to it is only 20 cm long. we draw both on a sheet of paper, using 1 cm on the page for every 10 cm on the ground.',
    'the model stands 5 m tall. a line on the wall marks every 50 cm from the floor. we count 10 spaces from the floor to the top of its head. the model barely fits inside the hall.',
    'find the dinosaur in hall 2. it has 3 horns and a wide shield behind its head. the name on the label has 11 letters. we copy the word triceratops into our notebooks and count them again.',
    'we drew 3 fossils in 15 minutes. one was a leaf, one was a tooth and one was a track. the track is 40 cm long. we add a scale to the drawing and leave our notebooks open beside the 5 m model in hall 2.',
  ],
  // 甜筒湾。练习读菜单、礼貌点单和分配份量。
  [
    'a milkshake is the first thing on the menu. pick a fruit, add a scoop of ice cream and pour in some milk. the blender turns it all into a cold pink drink.',
    'lemon sorbet is the special of the day. it tastes sweet at first and sharp a moment later. the shop serves it in a small glass bowl with a fresh green mint leaf on top.',
    'add some almonds. sprinkle them over the ice cream just before you serve it so they stay crisp. for a different topping, slice a banana and arrange the pieces around the bowl.',
    'one scoop, please. make it lemon sorbet and add some almonds. my friend would like a milkshake with fresh strawberries. we take our order outside and sit on the low wall by the sea.',
    'a cup, not a cone. the wind is strong today and a cup is easier to carry. the server gives us a little wooden spoon and a paper napkin with a picture of a boat on it.',
    'mango and strawberry are the two most popular choices. the first scoop is bright yellow and the second one is pink. together they look like the sunset over the fishing boats.',
    'two iced teas, please. one with a slice of lemon and one without. the server marks the lids so we can tell them apart. a tiny bright yellow circle tells us which cup has the lemon.',
    'mix, pour, and freeze. those are the steps on the card for making fruit ice pops. we mix mango and strawberry juice, pour it into 6 small cups and put the cups in the freezer until the next morning.',
    'one slice of cake to go. the baker folds a flat piece of card into a box and slides the cake inside. a strip of blue paper around the box keeps the lid in place.',
    'one for you, one for me. the baker gives us two tiny cookies shaped like shells. we decide to save them for later and split the last piece of chocolate cake between us.',
    'the pie is just sweet enough. the apples give it a little color and the lemon juice adds a sharp taste. the baker tells us to try it warm with a small scoop of vanilla ice cream.',
    'we share a sundae by the sea. one scoop of mango, one of strawberry and two little shell cookies sit in a glass bowl. one for you, one for me. by the time the sun goes down, only two spoons are left.',
  ],
  // 火箭港。让玩具猫头鹰随飞船一起解开月球照片的谜。
  [
    'flight log, day 1. our crew has 3 seats and 4 names on the list. the last name belongs to a toy owl. we give it a pocket next to the window.',
    'we pack a folded map of the moon, a camera and a red pencil. the little brown owl is ready to go. its job is to show us the moment we start to float.',
    'from the launch tower we see a blue planet painted on the side of our rocket. a tiny gold dot marks our island. soon we will see the real thing from our round window.',
    'check the radio. the crew at the tower sends 3 short beeps. we send 3 back. the last voice we hear before the countdown asks us to save a seat by the window for a very small owl.',
    '3, 2, 1, lift off. the rocket climbs slowly into a thick bank of clouds. for a moment the window is white. then the clouds fall away like a blanket.',
    'we are now in orbit. the toy owl drifts out of its pocket and turns upside down. so does the camera. with the floor above our heads, it is hard to tell which way is up.',
    'open the solar panels. two silver wings unfold in the sunlight. each panel can turn light into electricity. a green bar on the screen shows how much power is left in the battery.',
    'a signal arrives at noon. a school on our island wants a picture of our blue planet. we line up the camera, wait for a gap in the clouds and press the button. a tiny wing floats into the frame.',
    'we have landed on a dusty plain. take 6 photos of the moon. put them in 2 rows of 3. a round shadow by a crater seems to move from one picture to the next.',
    'bring back 2 bags of rocks. the first bag holds dark stones from a plain. the second holds pale stones from a hill. we label each bag with a place and a date. we seal both bags.',
    'close the hatch and buckle up. the owl goes back in its pocket. before leaving the moon, we check the bags, the camera and the flight log. on the trip home we see a thin blue line above the ocean.',
    'our capsule lands in the ocean. the radio beeps 3 times. a boat picks us up, along with 2 bags of rocks and 6 moon photos. we spread out the pictures and solve the mystery of the moving shadow. our toy owl was in the way.',
  ],
  // 暮色书屿。五线谱上的小鸟和旧书里的旋律。
  [
    'we find a used book on a shelf beside the piano. the cloth cover is blue. inside, someone has drawn a row of tiny black birds on 5 thin lines.',
    'put on the headphones and press play. a low note gives way to a high one. we follow the birds on the page with a finger. they go up and down with the tune.',
    'we find a blank page in our own notebook. we draw 5 lines across it. the music goes up 3 steps and down 2, so we sketch a little flock of birds to show the path of the tune.',
    'the next track is called rain on repeat. we hear a drop, a splash and a roll of thunder. the same 3 sounds come back in the same order. we have found a loop. we draw the pattern on our 5 lines.',
    'a seat by the window gives us a view of the wet cobbled street. a book lies open on the piano. outside, 5 real birds land in a row on a wire above the shop.',
    'write down the title. add the name of the singer and the date of the recording. under the title we leave a little space to draw the sounds we hear outside the shop.',
    'turn to page 27, please. a pencil mark points to the bird on the top line. below it, a note tells us to look for the same bird on the cover of the blue book. one wing is white.',
    'your note is still here. it sits between pages 26 and 27. beside the title you drew a bird with one white wing and wrote a tune for it. we carry the book to the piano to find out how your bird sings.',
    'a piano plays in the shop. the first 3 notes climb like birds on a wire. then the player lifts both hands. even the pause is part of the music. it lasts 2 beats.',
    'turn the music down a little. listen for the softer sounds behind the tune. a brush sweeps across a drum, a foot taps the floor and a page turns near the piano. the rain keeps time.',
    'we share a pair of earphones. the left side plays a tune on the piano. the right side plays it on a flute. when we swap sides, we each hear a different bird. both tunes end on the same high note.',
    'the song ends, but we read on. on a slip of paper we draw 5 birds in a row, each a little higher than the last. we slide our song between pages 26 and 27 and put the blue book back. the next reader has a new tune to play.',
  ],
  // 月桂花园。观察光、影、倒影和声音里的规律。
  [
    'a quiet path runs from the gate to the pond. our shoes are soft on the moss. a snail has written one bright line across the dark green path.',
    'silver light slips through the leaves and falls on a stone. we hold up two fingers above the stone. a rabbit with two long ears appears in the shadow.',
    'two wings at rest look just like a leaf. one thin silver line runs down the middle. we watch until the leaf opens and shows us a pair of bright blue spots like tiny eyes.',
    'a drop of dew hangs from a blade of grass. we lean closer. in that single drop of water, the garden gate is upside down. the quiet path runs up into the sky, and the moon lies at our feet.',
    'a butterfly drifts by. its wings open like the pages of a painted book. blue, brown, blue, brown. it folds the book and vanishes among the leaves.',
    'leaves stir in the wind. a soft green hiss travels from tree to tree. a seed with a single papery wing spins past our noses and lands on the garden path between our shoes.',
    'the air smells of roses. a puff of wind shakes one pale pink petal free. it turns in the air like the seed we saw, then lands like a small boat on the pond. a beetle climbs aboard.',
    'the pond holds a tiny moon. one pink petal sails across it with a beetle aboard. a frog dives in and breaks the moon into silver coins. we wait until the last circle fades and the coins become a moon again.',
    'our steps echo on the stones. we walk in pairs, two quick steps and one slow step. the garden wall sends the little rhythm back to us. soon we have a song.',
    'a moth circles the garden lamp. its shadow grows as it flies closer to the light. a tiny moth on a quiet night can make a giant dance on the wall. we wave to the giant.',
    'fireflies blink among the trees. one green flash rises from the grass. two more answer by the pond. we put away the lamp and let the tiny sparks guide us. even the stars seem to blink in reply.',
    'we sit still and hear the garden. leaves whisper, water taps the stones and a frog sings one low note from the pond. the moon is whole again. a silver line leads back to the gate. the snail has found its way home.',
  ],
  // 疾风湾。用分段计时、路标和小数点读懂比赛。
  [
    'team no. 7 has a red car with a white stripe. our crew has 4 people. one person reads the map, one watches the clock and 2 look after the wheels.',
    'turn 3 ahead, says the sign. turn 1 curves left and turn 2 curves right. we mark the third turn in blue on our paper map and trace a path back to the start.',
    '2 laps to go. we have finished 6 laps of the warmup. the board shows 6/8. after one more lap it will show 7/8. at 8/8 we can wave to the crew and head into the pit lane.',
    'limit 40 km/h in the pit lane. car 7 slows from 60 km/h to 40 km/h. the speed drops by 20 km/h. after 8 laps we pass the last turn. the crew waves a flag at pit no. 7 to guide us in.',
    'we stop for 6 s. the clock starts at 12 s and stops at 18 s. the crew writes both times on a card for our practice run. the letter s stands for seconds.',
    'each lap is 5 km. the first 2 km take us past the sea. the next 3 km take us over a hill. on the map we mark the halfway point at 2.5 km, partway up the first slope.',
    'check all 4 tires. the left pair has 2 blue dots and the right pair has 2 red dots. we count 4 dots on our list, check the time and send car 7 back out for a timed lap of 5 km.',
    '500 m to the finish, then 250 m, then 100 m. the last 500 m is half a kilometer. on a lap of 5 km we have covered 4.5 km when we reach the first sign. the crew counts down the final meters of our timed lap.',
    'a new best of 82.5 s goes on the board for car 7. the old best was 83.0 s. we took half a second off our time. even a tiny decimal point matters.',
    'the race is on. car 9 is on lap 12 of 15. it has finished 11 laps. when it crosses the line again, it will have 3 laps left. car 7 is just behind it on the same lap.',
    '3 laps of 5 km make 15 km. a full race of 15 laps is 75 km. at the end of lap 12 the cars have covered 60 km. our crew points to 3 empty boxes on the board. each box stands for 5 km.',
    'we finish just 0.3 s apart. car 7 takes 1250.2 s and car 9 takes 1250.5 s. that is 3 tenths of a second. after 15 laps and 75 km, the two crews gather by the finish line. we trade red and blue flags and take a photo together.',
  ],
  // 机甲坞。从单条指令到坐标、条件和循环。
  [
    'power on; go to the blue pad. our little robot rolls out of its box. blink once for yes; blink twice for no. the eyes flash once and the wheels spin.',
    'signal 10/10. the robot can hear every word. we send 3 simple commands; it gives 3 short beeps. the screen shows 3/3. now the robot is ready for its first test.',
    'test both arms one at a time. lift the left arm; lower the left arm. lift the right arm; lower the right arm. now lift both arms at once and give the robot a high five.',
    'look left; scan the shelf. look right; scan the floor. the robot finds a blue box under the desk. the label reads 8. signal 10/10. it lifts both arms and sends 3 beeps. the first test is complete.',
    'row 4, column 12 is our starting point. row 1 is at the top. rows run across; columns run up and down. a small blue star marks the square where they meet.',
    'move 3; turn right. start at row 4, column 12 and face north. after 3 steps the robot is at row 1, column 12. the right turn makes it face east. a shelf is one square away.',
    'sort bolts by size. put 4 small bolts in tray 1 and 6 large bolts in tray 2. count both trays; the total is 10. the screen shows 10/10 and a green star. slide the trays into box 8.',
    'pick up box 8; lift it onto the shelf at row 1, column 13. the robot scans the 2 trays inside the box. count the small bolts; count the large bolts. all 10 are in the right place. the screen reads 10/10.',
    'if blocked, turn left. if the path is clear, move 1 square. on a new grid a toy duck rolls into the path. the robot turns left and waits for the next command.',
    'the duck moves aside. repeat 3 times; then stop. each time, move 2 squares and blink once. on a clear path the robot moves 6 squares in all. the screen shows 3/3 and the wheels stop.',
    'return to base and recharge. the battery shows 1/4. after a short rest it shows 2/4. that is half a charge. at 4/4 the robot can leave the blue pad again. it blinks once for each quarter of a charge.',
    'save the log; shut down the robot. the last page lists 3 blinks, 10 bolts and box 8 on the shelf. signal 10/10. battery 4/4. just before the screen goes dark, a tiny duck appears in row 4, column 12. it blinks once and waves.',
  ],
];

function buildTrack(track: (typeof tracks)[number], lessons: string[][]): (typeof tracks)[number] {
  return track.map(({ skill, levels }, island) => ({
    skill,
    levels: levels.map(([title, , tip], level) => [title, lessons[island]![level]!, tip] as const),
  }));
}

export const challengeTracks: typeof tracks = [
  buildTrack(tracks[0], easy),
  buildTrack(tracks[1], advanced),
];
