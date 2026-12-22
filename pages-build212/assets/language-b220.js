// The language of the game, Chinese or English. A plain script, because the track page is one too and runs before the modules.
// The Chinese text is the key; this file holds its English. {name} marks a value filled in by the caller.
(function () {
  'use strict';

  var STORAGE_KEY = 'f1ti-language';
  var CHANGE_EVENT = 'f1ti:language';
  var TITLES = { zh: 'Formula TI | 测测你的 Formula TI', en: 'Formula TI | Find your driver match' };

  var ENGLISH = {
    // Shared
    '请横屏游戏': 'Turn your phone sideways to play',
    '语言': 'Language',
    '跳过': 'Skip',
    '继续': 'Continue',
    '重试': 'Try again',
    '加载中': 'Loading',
    '哎呀,出错了,请重启试试吧~': 'Something went wrong. Reload the page to try again.',
    '返回上一页': 'Back',

    // Home and how to play
    'Formula TI 主菜单': 'Formula TI main menu',
    '开始游戏': 'Play',
    '玩法指南': 'How to play',
    '返回主菜单': 'Back to main menu',
    '基本操作': 'Controls',
    '油门': 'Throttle',
    '刹车': 'Brake',
    '左转': 'Left',
    '右转': 'Right',
    '切换视角': 'Camera',
    '弯道': 'Corners',
    '入弯前减速，出弯时给油。': 'Brake before you turn in, then get back on the throttle at the exit.',
    '赛道边界': 'Track limits',
    '驶出赛道会损失速度和抓地力。': 'Running off the track costs you speed and grip.',
    '赛制': 'Race',
    '单圈决胜，冲线后揭晓你的赛车人格。': 'One lap. Cross the line to find out which F1 character you are.',

    // Tracks
    '选择赛道': 'Choose track',
    '返回玩法指南': 'Back to how to play',
    '确认赛道': 'Select track',
    '上海国际赛车场': 'Shanghai International Circuit',
    '上海赛车场': 'Shanghai International Circuit',
    '上海': 'Shanghai',
    '上海 · 中国': 'Shanghai, China',
    '傍晚的上海国际赛车场发车直道': 'The start straight at Shanghai in the evening',
    '斯帕-弗朗科尔尚': 'Spa-Francorchamps',
    '斯帕': 'Spa',
    '斯塔沃洛 · 比利时': 'Stavelot, Belgium',
    '傍晚的斯帕赛道': 'Spa in the evening',
    '铃鹿赛道': 'Suzuka Circuit',
    '铃鹿': 'Suzuka',
    '铃鹿 · 日本': 'Suzuka, Japan',
    '傍晚的铃鹿赛道': 'Suzuka in the evening',
    '巴林国际赛道': 'Bahrain International Circuit',
    '巴林': 'Bahrain',
    '萨基尔 · 巴林': 'Sakhir, Bahrain',
    '傍晚的巴林国际赛道': 'Bahrain in the evening',
    '亚斯码头赛道': 'Yas Marina Circuit',
    '亚斯码头': 'Yas Marina',
    '阿布扎比 · 阿联酋': 'Abu Dhabi, UAE',
    '傍晚的亚斯码头赛道': 'Yas Marina in the evening',
    '巴塞罗那-加泰罗尼亚赛道': 'Circuit de Barcelona-Catalunya',
    '巴塞罗那': 'Barcelona',
    '蒙特梅洛 · 西班牙': 'Montmeló, Spain',
    '傍晚的巴塞罗那赛道': 'Barcelona in the evening',
    '滨海湾街道赛道': 'Marina Bay Street Circuit',
    '滨海湾': 'Marina Bay',
    '滨海湾 · 新加坡': 'Marina Bay, Singapore',
    '傍晚的滨海湾赛道': 'Marina Bay in the evening',
    '红牛环赛道': 'Red Bull Ring',
    '红牛环': 'Red Bull Ring',
    '斯皮尔伯格 · 奥地利': 'Spielberg, Austria',
    '傍晚的红牛环赛道': 'The Red Bull Ring in the evening',

    // Garage
    '赛车车库': 'Garage',
    '选择赛车': 'Choose car',
    '确认赛车': 'Select car',
    '上一辆赛车': 'Previous car',
    '下一辆赛车': 'Next car',
    '车身配色': 'Body colour',
    '涂装方案': 'Livery',
    '使用{name}': 'Use {name}',
    '使用{name}配色': 'Use {name}',
    '上传涂装图片': 'Upload a picture',
    '涂装图片预览': 'Your livery picture',
    '清除': 'Remove',
    '已清除': 'Removed',
    '涂装已应用': 'Livery applied',
    '该图片无法用作涂装': 'This picture cannot be used as a livery',
    '正在处理…': 'Reading the picture…',
    '正在生成涂装…': 'Painting the car…',
    '上传失败': 'Upload failed',
    '无法生成左右车衣设计图': 'The sides of the car could not be painted',
    '无法生成车头车尾车衣': 'The nose and rear of the car could not be painted',
    '图片无法读取': 'This picture could not be read',
    '图片读取失败': 'This picture could not be read',
    '请选择图片文件': 'Choose a picture file',
    '图片不能超过 8MB': 'Pictures can be up to 8 MB',
    '无法处理图片': 'This picture could not be processed',
    '自定义涂装': 'Custom livery',
    '上传图片，生成整车涂装': 'Upload a picture to paint the whole car',
    '自选配色': 'Custom colour',
    'Formula TI 特涂': 'Formula TI livery',
    'NYU 紫': 'Violet',
    '竞速红': 'Red',
    '电光蓝': 'Blue',
    '活力橙': 'Orange',
    '亮黄': 'Yellow',
    '翡翠绿': 'Emerald',
    '青色': 'Cyan',
    '品红': 'Magenta',
    '银白': 'Silver',
    '哑光黑': 'Black',
    '纯色': 'Plain',
    '红白经典': 'Classic',
    '银黑青线': 'Teal',
    '橙黑切面': 'Orange',
    '蓝白箭锋': 'Blue',
    '紫金翼面': 'Gold',
    '绿黑渐切': 'Lime',
    '银白红脊': 'Silver',

    // Race settings
    '比赛设置': 'Race settings',
    '返回选择赛车': 'Back to car selection',
    '难度': 'Difficulty',
    '简单': 'Easy',
    'AI 车手圈速较慢': 'Rivals lap slowly',
    '中等': 'Medium',
    'AI 车手圈速适中': 'Rivals keep a steady pace',
    '困难': 'Hard',
    'AI 车手圈速最快': 'Rivals at full pace',
    '操控': 'Controls',
    '键盘': 'Keyboard',
    'WASD / 方向键': 'WASD or arrow keys',
    '按键': 'Buttons',
    '触屏按键转向': 'Steer with on-screen buttons',
    '摇杆': 'Stick',
    '触屏摇杆转向': 'Steer with an on-screen stick',
    '体感': 'Tilt',
    '倾斜设备转向': 'Steer by tilting your device',
    '语音': 'Voice',
    '关闭': 'Off',
    '仅保留音效与音乐': 'Sound effects and music only',
    '解说': 'Commentary',
    '实时赛事解说': 'Live race commentary',
    '工程师': 'Engineer',
    '刹车点与走线提示': 'Calls for braking and corners',
    '画面': 'Graphics',
    '性能': 'Performance',
    '帧率优先': 'Higher frame rate',
    '画质': 'Quality',
    '光影效果优先': 'Better light and shadows',
    '视角': 'Camera',
    '座舱': 'Cockpit',
    '车手第一视角': "The driver's view",
    '车顶': 'T-cam',
    '转播机位': 'The TV camera above the driver',
    '追车': 'Chase',
    '车后跟随视角': 'Follows behind the car',
    '赛车线': 'Racing line',
    '开启': 'On',
    '显示推荐行车线': 'Show the ideal line on the track',
    '隐藏推荐行车线': 'Hide the ideal line',
    '开始比赛': 'Start race',
    '个人最快圈 {time}': 'Personal best {time}',
    '暂无圈速记录': 'No lap time yet',

    // Loading
    '正在加载赛道': 'Loading track',
    '正在准备比赛': 'Getting ready to race',
    '赛道加载失败，请检查网络': 'The track did not load. Check your connection.',
    '点击屏幕重新加载': 'Tap to reload',
    '赛车模型加载中...': 'Loading cars',
    '无法初始化 3D 引擎': '3D graphics could not start',
    '请使用最新版 Chrome 或 Safari，并开启硬件加速。': 'Use an up-to-date Chrome or Safari with hardware acceleration turned on.',

    // Race
    '当前圈': 'Current lap',
    '第 {place} / {total}': 'P{place} / {total}',
    '近距追车': 'Chase',
    '远距追车': 'Far chase',
    '车顶视角': 'T-cam',
    '车侧视角': 'Sidepod',
    '座舱视角': 'Cockpit',
    '切换视角（V / 1–{count}）': 'Change camera (V / 1–{count})',
    '切换视角，当前{view}': 'Change camera, now {view}',
    '向左转向': 'Steer left',
    '向右转向': 'Steer right',
    '转向摇杆': 'Steering stick',
    '键盘控制:↑/W 油门,↓/S 刹车,←→/A D 转向,Shift = DRS': 'Keyboard: ↑/W throttle, ↓/S brake, ←→/A D steer, Shift DRS',
    '按键模式:左侧方向键转向，右侧油门和刹车': 'Buttons: steer on the left, throttle and brake on the right',
    '摇杆模式:左侧摇杆转向，右侧油门和刹车': 'Stick: steer on the left, throttle and brake on the right',
    '陀螺仪模拟:移动鼠标转向，屏幕踏板控制油门和刹车': 'Tilt preview: steer with the mouse, use the on-screen pedals',
    '陀螺仪模式:倾斜手机转向，屏幕踏板控制油门和刹车': 'Tilt: turn your phone to steer, use the on-screen pedals',
    '体感不可用,已回退到默认控制': 'Tilt is not available, so the default controls are on',
    '今日天气:{weather}': 'Weather: {weather}',
    '☀️ 正午晴天': '☀️ Sunny',
    '🌅 清晨': '🌅 Early morning',
    '🌇 黄昏': '🌇 Dusk',
    '☁️ 阴天': '☁️ Overcast',
    '🌧️ 暴雨': '🌧️ Heavy rain',
    '🌙 夜晚': '🌙 Night',

    // Spoken by the engineer
    '前方急弯,准备刹车': 'Tight corner ahead. Brake.',
    '左弯': 'Left',
    '右弯': 'Right',
    '直道,全力加速': 'Straight ahead. Push now.',
    '回到赛道': 'Get back on track.',

    // After the finish
    '终点回放': 'Finish replay',
    '完赛': 'Finished',
    '点击继续': 'Tap to continue',
    '匹配度': 'Match',
    '名次': 'Position',
    '圈速': 'Lap time',
    '最高时速': 'Top speed',
    '撞墙': 'Wall hits',
    '接触对手': 'Contact with rivals',
    '次': '',
    '刷新个人最快圈': 'New personal best',
    '个人最快圈': 'Personal best',
    '比赛结果': 'Race result',
    '重新比赛': 'Race again',
    '返回比赛设置': 'Race settings',

    // Driver match
    '你的赛车人格': 'Your racing personality',
    '也有点像': 'Also a bit like',
  };

  function initialLanguage() {
    var saved = null;
    try { saved = localStorage.getItem(STORAGE_KEY); } catch (error) { console.warn('[F1TI] language choice not readable:', error); }
    if (saved === 'zh' || saved === 'en') return saved;
    return /^zh\b/i.test(globalThis.navigator && navigator.language || '') ? 'zh' : 'en';
  }

  var language = initialLanguage();

  function translate(text, values) {
    var result = language === 'en' && Object.hasOwn(ENGLISH, text) ? ENGLISH[text] : String(text);
    return values ? result.replace(/\{(\w+)\}/g, function (mark, name) { return name in values ? String(values[name]) : mark; }) : result;
  }

  // For text that is already on the page when the language changes.
  function live(node, text) {
    var write = function () { node.textContent = translate(text); };
    write();
    addEventListener(CHANGE_EVENT, write);
  }

  function writePage() {
    document.documentElement.lang = language === 'zh' ? 'zh-CN' : 'en';
    document.title = TITLES[language];
  }

  function set(next) {
    if ((next !== 'zh' && next !== 'en') || next === language) return;
    language = next;
    try { localStorage.setItem(STORAGE_KEY, next); } catch (error) { console.warn('[F1TI] language choice not saved:', error); }
    writePage();
    dispatchEvent(new Event(CHANGE_EVENT));
  }

  globalThis.__F1TI_LANGUAGE__ = { get current() { return language; }, translate: translate, live: live, set: set, english: ENGLISH };
  if (!globalThis.document) return;
  writePage();
  document.addEventListener('DOMContentLoaded', function () {
    var turnPhone = document.querySelector('#rotate-mask div:last-child');
    if (turnPhone) live(turnPhone, '请横屏游戏');
  });
})();
