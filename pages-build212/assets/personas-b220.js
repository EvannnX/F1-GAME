// The twenty drivers a race can match, and which one it looks like. Texts are [Chinese, English].

const MARKS = ['pace', 'consistency', 'clean', 'cornering', 'braking', 'racingLine', 'attack', 'defense', 'risk', 'comeback', 'pressure', 'management']

// Marks of an ordinary lap, and how far they usually move. Habits decide the match, not speed alone.
const TYPICAL = {
  pace: [82, 11], consistency: [82, 9], clean: [76, 18], cornering: [80, 11], braking: [74, 11], racingLine: [76, 11],
  attack: [68, 15], defense: [67, 11], risk: [47, 14], comeback: [69, 14], pressure: [71, 9], management: [74, 9],
}

/** `style`: how the driver differs from an ordinary lap, in usual steps. `accent`: page colour, `bright`: the same for text.
 * `pose`: pictures that are not a standing figure. */
export const PERSONAS = [
  {
    code: 'ALON', name: ['头哥', 'The Fossil'], driver: ['Fernando Alonso', 'Fernando Alonso'], accent: '#0b7a5a', bright: '#5fe0b4',
    style: { defense: 1.4, pressure: 1.2, management: 0.8, attack: 0.5, comeback: 0.5 },
    line: ['44 岁，还在呢。', '44 and still here.'],
    story: ['你是围场里的一块活化石。同龄人在写回忆录，你在写明年的计划。规则有几个漏洞你门儿清，一辆烂车到你手里也能多榨出两个名次。问你什么时候退，你说再看看。明年再问，还是再看看。',
      "You are the paddock's living fossil. Others your age are writing memoirs while you plan next season. You know every loophole in the rule book and can drag a bad car two places higher than it deserves. Retirement? You'll think about it. You said that last year too."],
    tags: [['老辣', '钻空子', '能磨', '不退休'], ['Crafty', 'Stubborn', 'Unretired']],
  },
  {
    code: 'ANTO', name: ['小孩', 'The Kid'], driver: ['Andrea Kimi Antonelli', 'Andrea Kimi Antonelli'], accent: '#0d8f7f', bright: '#6fffdc',
    style: { pace: 0.8, consistency: -1.3, racingLine: -1, risk: 0.9, clean: -0.4, management: -0.6 },
    line: ['不好意思，我还不能喝香槟。', "Sorry, I'm not old enough for the champagne."],
    story: ['大家都说这弯很难，你一脸困惑，因为你真没听懂难在哪。前辈花十五年悟出来的线路，你第一天瞎开就开出来了。赢了哭，输了也哭，被夸两句耳朵通红。香槟不能喝，奖杯照拿。',
      'Everyone says that corner is hard, and you look puzzled, because nobody ever told you why. What took others fifteen years you stumbled into on day one. You cry when you win, cry when you lose and go red at any compliment. No champagne for you, but you can keep the trophy.'],
    tags: [['天赋', '野路子', '爱哭', '未成年气质'], ['Gifted', 'Tearful', 'Fearless']],
  },
  {
    code: 'BOTT', name: ['工具人', 'The Wingman'], driver: ['Valtteri Bottas', 'Valtteri Bottas'], accent: '#8f1d36', bright: '#ff8ba0',
    style: { attack: -1, defense: -1.4, clean: 0.7, consistency: 0.7, risk: -0.5, comeback: -0.5 },
    line: ['Valtteri，轮到你了。', "Valtteri, it's your turn."],
    story: ['前半生五个字：轮到你让了。让路、挡人、顾大局，你样样做得漂亮，合影里总站在最边上。后来你想通了，留起胡子，骑上公路车。后半生也是五个字：老子自由了。',
      'The first half of your career went like this: move over, hold them up, think of the team. You did it beautifully and stood at the edge of every photo. Then something clicked. You grew a moustache, bought a road bike and stopped checking the mirrors.'],
    tags: [['靠谱', '让路', '胡子', '已自由'], ['Reliable', 'Selfless', 'Liberated']],
  },
  {
    code: 'GASL', name: ['加大师', 'The Comeback'], driver: ['Pierre Gasly', 'Pierre Gasly'], accent: '#c2558f', bright: '#ffa3d1',
    style: { comeback: 2, attack: 0.8, pressure: 0.6, consistency: 0.3 },
    line: ['小庙怎么了，我照样成佛。', "Small team? I'll still take the big trophy."],
    story: ['别人掉进谷底忙着往上爬，你先看了看风水，觉得不错，就地盖了座庙。越没人看好你，你跑得越顺，从后排发车反而浑身舒坦。当年把你从王座上推下去的人，现在都得排队来你庙里上香。',
      'Most people who hit rock bottom start climbing. You looked around, liked the view and built a temple there. The less anyone expects, the better you drive, and starting at the back suits you fine. The people who pushed you off the throne now queue for tickets.'],
    tags: [['逆袭', '后劲', '抗摔', '越加越大'], ['Resilient', 'Underrated', 'Unsinkable']],
  },
  {
    code: 'HMLT', name: ['老汉', 'The Old Hand'], driver: ['Lewis Hamilton', 'Lewis Hamilton'], accent: '#5b45b8', bright: '#b9aaff',
    style: { consistency: 0.9, racingLine: 1, braking: 1, cornering: 0.7, management: 0.8, clean: 0.7, pace: 0.8, risk: -0.4, comeback: 0.3 },
    line: ['轮胎没了，但我还在。', "The tyres are gone. I'm not."],
    story: ['所有人劝你坐下歇歇，你说再推一圈，推完发现又是全场最快。你的轮胎从第三圈起就“已经没了”，车却越开越快。年轻人还在研究你为什么没退步，你已经在挑下一套战袍了。',
      'They tell you to sit down. You say one more lap, and it turns out to be the fastest of the day. Your tyres have been "gone" since lap three, yet the car keeps getting quicker. While the kids work out why you haven\'t slowed down, you are choosing the next outfit.'],
    tags: [['七冠', '全能', '再推一圈', '会穿'], ['Complete', 'Ageless', 'Well-dressed']],
  },
  {
    code: 'KIMI', name: ['冰人', 'The Iceman'], driver: ['Kimi Räikkönen', 'Kimi Räikkönen'], accent: '#2f7fa8', bright: '#9fdcff',
    style: { pace: 0.8, management: 1.2, racingLine: -0.9, pressure: 0.6, attack: -0.4, risk: -0.4 },
    line: ['少管我。', 'Leave me alone.'],
    story: ['问你感觉怎么样，你说 Bwoah。问你战术如何，你说 Bwoah。能用一个字说完的事绝不用两个，能不去的场合绝不去。别人花八成力气表演努力，你把车开完，停好，回去吃雪糕。',
      'How do you feel? Bwoah. How was the strategy? Bwoah. You never use two words where one will do, and you skip every event you can. Others spend their energy looking busy. You drive the car, park it and go for an ice cream.'],
    tags: [['话少', '省电模式', '不解释', '雪糕'], ['Quiet', 'Unbothered', 'Efficient']],
  },
  {
    code: 'LNDO', name: ['急性子', 'The Short Fuse'], driver: ['Lando Norris', 'Lando Norris'], accent: '#d96400', bright: '#ffb066',
    style: { pace: 0.9, attack: 1.3, pressure: -1.1, comeback: 0.5, risk: 0.5, braking: -0.3 },
    line: ['急什么急，我已经是冠军了。', "What's the rush? I'm already champion."],
    story: ['等电梯超过十秒就跺脚，消息发出去两分钟没回，第二条已经写好了。你的焦虑直接接在油门上，越急越快。别人还在想要不要超，你已经又急又气地超完了，顺便在无线电里骂了自己一顿。',
      "Ten seconds at a lift and you're tapping your foot. Your nerves are wired straight to the throttle, so the more you fret, the faster you go. While others wonder whether to overtake, you have already done it, slightly annoyed, and told yourself off on the radio."],
    tags: [['秒回', '急攻', '直肠子', '自我批评'], ['Impatient', 'Quick', 'Self-critical']],
  },
  {
    code: 'LOCK', name: ['老四', 'Mr Almost'], driver: ['Charles Leclerc', 'Charles Leclerc'], accent: '#c1121f', bright: '#ff8a86',
    style: { pace: 1, cornering: 1.2, defense: -1.1, comeback: -0.7, pressure: -0.6, braking: 0.3 },
    line: ['差一点，永远差那么一点。', 'So close. Always so close.'],
    story: ['你快得离谱，就是差那么一点。差一点赶上地铁，差一点上领奖台，庆功宴的菜香都闻到了，门在你面前关上。策略组说“我们在查了”，你说好的。你坚信下一次就是那一次，全宇宙找不出比你更心碎的乐观主义者。',
      'You are absurdly quick and always one step short: one second late for the train, one place off the podium, close enough to smell the dinner before the door shuts. "We are checking," says the pit wall. You say okay, and still believe next time is the one.'],
    tags: [['单圈怪', '差一位', '在查了', '死心塌地'], ['Rapid', 'Unlucky', 'Hopeful']],
  },
  {
    code: 'MASI', pose: 'bust', name: ['马戏', 'The Ringmaster'], driver: ['Michael Masi', 'Michael Masi'], accent: '#2d5aa0', bright: '#9cc2ff',
    style: { clean: -1.8, consistency: -1.7, racingLine: -0.9, risk: 1.5, management: -1.4, pressure: -0.8, pace: -0.7 },
    line: ['这就是赛车。', 'We went car racing.'],
    story: ['第一次压线，你说不安全。第二次压线，你说这就是赛车。第三次，你说正在调查。没人知道你下一秒往哪开，包括你的方向盘。赛会为你这一圈连夜开会，最后的结论是：最终解释权归你所有。',
      "First time over the line: unsafe. Second time: that's racing. Third time: under investigation. Nobody knows where you'll go next, and that includes your steering wheel. The stewards met all night about this lap and ruled that you were right, probably."],
    tags: [['混乱', '薛定谔的线', '判官', '最终解释权'], ['Chaotic', 'Unpredictable', 'Official']],
  },
  {
    code: 'MILK', pose: 'sign', name: ['毒奶', 'The Jinx'], driver: ['围场毒奶解说', 'The Cursed Pundit'], accent: '#a30f24', bright: '#ff8f97',
    style: { pace: -1.1, risk: -1.1, clean: 0.9, attack: -0.9, cornering: -0.9, management: 0.6 },
    line: ['我觉得他能赢，完了。', "I think he'll win. Oh no."],
    story: ['你有一项被动技能：嘴。夸谁轮胎好，谁三十秒内爆胎。说谁今天稳了，谁下一弯就转。你这一圈开得格外小心，因为赛前不小心夸了自己一句。真希望谁赢，求你千万别说出来。',
      'You have one superpower, and it is your mouth. Praise someone\'s tyres and they puncture within thirty seconds. Call a race won and the leader spins at the next corner. You drove so carefully today because you had wished yourself luck. If you like somebody, please say nothing.'],
    tags: [['开口即灾', '玄学', '反着买', '自己很稳'], ['Cursed', 'Careful', 'Well-meaning']],
  },
  {
    code: 'PIAS', name: ['淡人', 'The Calm One'], driver: ['Oscar Piastri', 'Oscar Piastri'], accent: '#c97a12', bright: '#ffc774',
    style: { consistency: 1.4, risk: -1, pace: 0.6, pressure: 0.7, clean: 0.6, braking: 0.3 },
    line: ['哦，行。', 'Oh, okay.'],
    story: ['赢了，哦，行。被截胡了，哦，行。车着火了，哦，行。你的表情疑似出厂就焊死了，工程师得看数据才知道你醒着。对手开了半圈才发现不对劲：这人怎么一点错都没有，而且已经在我前面了。',
      'You won? Oh, okay. Someone took it off you? Oh, okay. The car is on fire? Okay. Your face left the factory in one setting, and your engineer checks the data to see if you are awake. Rivals notice you late, usually because you are in front of them.'],
    tags: [['面无表情', '零失误', '慢炖', '哦'], ['Calm', 'Precise', 'Deadpan']],
  },
  {
    code: 'RICO', name: ['大牙', 'The Grin'], driver: ['Daniel Ricciardo', 'Daniel Ricciardo'], accent: '#b8860b', bright: '#ffdc73',
    style: { braking: -1.4, attack: 1.3, risk: 1, comeback: 0.8, pressure: 0.5, cornering: 0.3 },
    line: ['人生苦短，先笑为敬。', 'Life is short. Smile first.'],
    story: ['你的刹车点在别人的护墙里。从后面三个车身冲进内线，超完还要咧嘴笑，三十二颗牙一颗不少。名次好不好另说，香槟一定得从鞋里喝。跟你比赛的人都很生气，跟你吃饭的人都很开心。',
      "Your braking point is somewhere inside other people's barriers. You dive in from three cars back, make it stick and show all thirty-two teeth. The result can wait, but the champagne has to come out of a shoe. Racing you is maddening. Dinner with you is great."],
    tags: [['晚刹', '大笑', '鞋里香槟', '气氛组'], ['Late-braking', 'Cheerful', 'Thirsty']],
  },
  {
    code: 'RUSS', pose: 'wide', name: ['优等生', 'The Head Boy'], driver: ['George Russell', 'George Russell'], accent: '#0f7f83', bright: '#7ff0ee',
    style: { racingLine: 1.5, braking: 1.2, clean: 0.5, management: 0.3, pace: -0.1, attack: -0.3 },
    line: ['请看 PPT 第 7 页。', 'Please turn to slide 7.'],
    story: ['寒假作业开学前一个月就写完的人，就是你。每个弯你都有预案，预案还有目录和附录。别人凭感觉刹车，你凭第 7 页。整个围场只有你知道灭火器放在哪，也只有你会在冲线以后补一份复盘。',
      "You finished your holiday homework a month early. Every corner has a plan, and the plan has an appendix. Others brake by feel; you brake by slide 7. You're the only one in the paddock who knows where the fire extinguisher is, and the only one writing a report after the flag."],
    tags: [['有预案', '教科书走线', 'T 字站姿', '交作业'], ['Prepared', 'Textbook', 'Punctual']],
  },
  {
    code: 'STEI', name: ['教官', 'The Drill Sergeant'], driver: ['Guenther Steiner', 'Guenther Steiner'], accent: '#8c3b30', bright: '#ffab98',
    style: { clean: -1.7, attack: 1.2, defense: 0.6, risk: 0.9, pressure: 0.3, consistency: -0.3 },
    line: ['今天的英语课开始了。', "Today's English lesson starts now."],
    story: ['别人开会还在斟酌措辞，你三句话就把问题、原因和大家的周末全解决了。你的车身上有别人的漆，别人的车上也有你的漆。骂人最狠的是你，护短最狠的也是你，护的方式是再骂一顿。',
      "Others are still choosing their words when you've covered the problem, the cause and everyone's weekend in three sentences. There is paint from other cars on yours, and the other way round. Nobody shouts louder at the team or defends it harder. You defend it by shouting."],
    tags: [['嗓门', '硬碰硬', '护短', 'F 开头'], ['Loud', 'Loyal', 'Dented']],
  },
  {
    code: 'STRL', name: ['少爷', 'The Heir'], driver: ['Lance Stroll', 'Lance Stroll'], accent: '#176b45', bright: '#93e8b5',
    style: { pace: -1.1, defense: 0.9, braking: -0.8, clean: -0.6, management: 0.3, cornering: -0.6 },
    line: ['我爸说今天会下雨。', 'My dad says it will rain.'],
    story: ['你的起跑线在别人的终点后面两百米。堵在你身后的人闪了一圈灯，你以为是在打招呼，还挥了挥手。明明可以在家躺着数钱，你偏要每个周末准时来上班，还挺认真。这份定力，有钱也买不到。',
      "Your starting line is two hundred metres past everyone else's finish. The queue behind you flashed its lights for a whole lap, and you waved back. You could be at home counting money, yet you turn up on time every weekend and take it seriously. That is one thing money can't buy."],
    tags: [['松弛', '不着急', '准时上班', '天气预报'], ['Relaxed', 'Punctual', 'Weatherproof']],
  },
  {
    code: 'TIFS', pose: 'crowd', name: ['受苦人', 'The Believer'], driver: ['Tifosi', 'The Tifosi'], accent: '#b30d1b', bright: '#ff918b',
    style: { pace: -1.2, comeback: -1.2, defense: -0.9, clean: -0.6, pressure: 0.8, consistency: -0.6 },
    line: ['明年，明年一定行。', 'Next year. Definitely next year.'],
    story: ['赛季开始，充满希望。赛季过半，希望没了。赛季结束，明年一定行。这个循环你已经转了二十年，策略组哪天没出错，你反而坐立不安。这一圈跑成这样你也不生气，旗子都带来了，先挥了再说。',
      "The season starts and you're full of hope. By summer the hope is gone. By winter it's next year for sure. You have been round this loop for twenty years, and a race without a strategy mistake makes you nervous. Today's lap? Never mind. You brought the flag, so wave it."],
    tags: [['痴心', '嗓子哑了', '二十年', '还信'], ['Faithful', 'Hoarse', 'Hopeful']],
  },
  {
    code: 'TOTO', name: ['马桶', 'The Boss'], driver: ['Toto Wolff', 'Toto Wolff'], accent: '#1f6f78', bright: '#8fe6ea',
    style: { attack: 1.1, defense: 1.1, management: 0.7, consistency: 0.9, pressure: -0.6, risk: 0.4, pace: 0.4 },
    line: ['耳机是消耗品。', 'Headphones are consumables.'],
    story: ['一切顺利时，你衬衫笔挺，谈笑风生。慢了 0.1 秒，最近的那张桌子就要遭殃。你攻得狠，守得严，算得清。赢了说我们是一个团队，输了发一封措辞精确的邮件。车队仓库里，你的耳机按箱备货。',
      'When it goes well, you are charming and perfectly ironed. When you lose a tenth, the nearest desk pays for it. You attack hard, defend hard and keep count. A win is "a team effort". A defeat is a carefully worded email. The stores order your headphones by the crate.'],
    tags: [['控场', '拍桌', '精算', '费耳机'], ['Commanding', 'Calculating', 'Expensive']],
  },
  {
    code: 'VETL', name: ['歪头', 'The Head Tilt'], driver: ['Sebastian Vettel', 'Sebastian Vettel'], accent: '#28469c', bright: '#a3bcff',
    style: { cornering: 0.8, racingLine: 0.7, consistency: -1.2, attack: -0.6, risk: -0.2, clean: -0.3 },
    line: ['转了，但没关系。', "I spun. It's fine."],
    story: ['你快过，也转过，有时候两件事发生在同一个弯。别人转完骂车，你转完歪头想了想，顺手把路边的垃圾捡了。赢不赢的已经不急了，蜜蜂等着你回去喂，孩子放学也得有人接。',
      "You've been fast and you've spun, sometimes in the same corner. Others blame the car. You tilt your head, think about it and pick up some litter on the way back. Winning isn't urgent any more. The bees need feeding, and someone has to do the school run."],
    tags: [['看开了', '原地转圈', '养蜂', '捡垃圾'], ['Wise', 'Dizzy', 'Beekeeper']],
  },
  {
    code: 'VSTP', name: ['汽车人', 'The Machine'], driver: ['Max Verstappen', 'Max Verstappen'], accent: '#c8261c', bright: '#ff8078',
    style: { pace: 1.5, cornering: 1.2, attack: 0.6, risk: 0.9, comeback: 0.4, defense: 0.4, management: -0.3 },
    line: ['你们太慢了。', "You're all too slow."],
    story: ['你的人生只认一个道理：快就是对的，慢就是错的，废话比慢还错。别人下班回家，你下班回家开模拟器。通讯录短得像俳句，衣柜里永远同款同色。让你委婉一点，你看了对方一眼，又快了两秒。',
      'You know one thing about life: fast is right, slow is wrong and small talk is worse. Others go home after the race. You go home and switch on the simulator. Your contact list is shorter than a haiku. Someone asked you to be more tactful, so you went two seconds quicker.'],
    tags: [['快', '更快', '不委婉', '模拟器'], ['Fast', 'Faster', 'Blunt']],
  },
  {
    code: 'ZHOU', name: ['先行者', 'The Trailblazer'], driver: ['周冠宇', 'Zhou Guanyu'], accent: '#6a3fa0', bright: '#d0b0ff',
    style: { clean: 1, comeback: 0.9, management: 0.8, risk: -0.9, pace: -0.4, attack: 0.2 },
    line: ['总要有人先走这一步。', 'Somebody has to go first.'],
    story: ['在你之前，那扇门是关着的。你一声不吭把它推开，还顺手把门槛擦干净了。你开得稳，不抢戏，名次一格一格往前挪。后面的人踩着你的车辙往前冲，大概不会想到，第一道辙最难压。',
      'Before you, that door was shut. You pushed it open without a word and wiped the step on your way in. You drive tidily, stay out of the drama and move up one place at a time. The people following your tracks may never know how hard the first set was to lay.'],
    tags: [['第一个', '不抢戏', '稳', '开门的人'], ['First', 'Steady', 'Modest']],
  },
]

/* ---------- matching ---------- */

// Evens out how often each driver comes up. Made by tools/personas/balance.mjs.
const HANDICAP = { ALON: -0.37, ANTO: 0.02, BOTT: -0.18, GASL: 0.03, HMLT: 0.25, KIMI: -0.21, LNDO: 0.4, LOCK: -0.18, MASI: 0.42, MILK: 0.28, PIAS: -0.12, RICO: 0.02, RUSS: -0.14, STEI: -0.25, STRL: 0.15, TIFS: -0.03, TOTO: -0.17, VETL: -0.33, VSTP: 0.13, ZHOU: 0.26 }

const STYLE_WEIGHT = 1.15
const LONGEST_STEP = 2.5
const BEST_PERCENT = 99
const PERCENT_PER_STEP = 7
const LOWEST_PERCENT = 40

const step = (marks, key) => {
  const [usual, spread] = TYPICAL[key]
  return Math.max(-LONGEST_STEP, Math.min(LONGEST_STEP, ((marks[key] ?? usual) - usual) / spread))
}

/** All drivers with a match in percent, the closest first. */
export function rankPersonas(marks, handicap = HANDICAP) {
  const steps = MARKS.map((key) => step(marks, key))
  return PERSONAS.map((persona) => {
    const distance = (handicap[persona.code] ?? 0) + Math.hypot(...MARKS.map((key, i) => steps[i] - STYLE_WEIGHT * (persona.style[key] ?? 0)))
    return { persona, distance, percent: Math.max(LOWEST_PERCENT, Math.min(BEST_PERCENT, Math.round(BEST_PERCENT - PERCENT_PER_STEP * distance))) }
  }).sort((a, b) => a.distance - b.distance)
}

/* ---------- what happened in the race ---------- */

const FAST_KMH = 290
const STEADY_KMH = 240
const MANY_WALLS = 3
const times = (count) => (count === 1 ? 'once' : count === 2 ? 'twice' : `${count} times`)

function contactRemark({ wallHits: walls, carHits: cars, finalPosition }) {
  if (walls >= MANY_WALLS) return [`撞墙 ${walls} 次。墙没动，但墙记住你了。`, `You hit the wall ${times(walls)}. The wall is fine and remembers your face.`]
  if (walls && cars) return [`蹭墙 ${walls} 次，蹭人 ${cars} 次，一碗水端平。`, `You touched the wall ${times(walls)} and rivals ${times(cars)}. Nobody felt left out.`]
  if (walls) return [`和墙打了 ${walls} 次招呼，墙的态度比较强硬。`, `You said hello to the wall ${times(walls)}. It did not move over.`]
  if (cars) return [`和对手贴了 ${cars} 次，记得把后视镜还给人家。`, `You leaned on a rival ${times(cars)}. Please return the mirror.`]
  if (finalPosition === 1) return ['零碰撞拿第一，修车师傅今天准点下班。', 'First place and not a scratch. The mechanics went home on time.']
  return ['全程零碰撞，保险公司想请你吃饭。', 'Not a single scratch. Your insurer would like to buy you dinner.']
}

function speedRemark({ topSpeedKmh }) {
  const speed = Math.round(topSpeedKmh)
  if (speed >= FAST_KMH) return [`直道飙到 ${speed} km/h，路边的广告白买了。`, `${speed} km/h on the straight. The sponsors want their boards back.`]
  if (speed >= STEADY_KMH) return [`尾速 ${speed} km/h，快得刚好还能听见工程师叹气。`, `${speed} km/h on the straight, just slow enough to hear your engineer sigh.`]
  return [`尾速 ${speed} km/h，沿途风景应该都看清了。`, `${speed} km/h on the straight. You must have enjoyed the view.`]
}

/** Two lines about this race. */
export const raceRemarks = (race) => (race ? [contactRemark(race), ...(race.topSpeedKmh > 0 ? [speedRemark(race)] : [])] : [])
