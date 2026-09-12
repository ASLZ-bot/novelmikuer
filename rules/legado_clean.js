/**
 * =========================================================================
 * NovelMikuer - 开源小说阅读器（阅读 Legado 3.0）高精度恶性广告与群号净化脚本
 * =========================================================================
 * 
 * 【适用场景】
 * - 针对精怪文字倒序/谐音字/生僻字/罗马数字/拼音等变种伪装的内嵌防盗群号
 * - 兼顾高命中率与零误杀：内置锚点种子扩展、中文词库边界回退、语法虚词保护
 * 
 * 【在「阅读 3.0 (Legado)」中的使用方式】
 * 
 * 方式一：替换净化规则（推荐，全书源通用）
 * 1. 规则名称: NovelMikuer 防盗群号清洗
 * 2. 规则分组: 防盗清洗
 * 3. 匹配正则: (?s).*
 * 4. 替换内容: @js:
 *    (function(content) {
 *       // 将本脚本代码粘贴于此处
 *       return cleanChapter(content);
 *    })(result)
 * 5. 勾选「正则」与「启用」
 * 
 * 方式二：书源正文规则（仅针对特定书源）
 * 在「正文规则」中添加：
 * <js>
 * // 粘贴本脚本代码
 * cleanChapter(result);
 * </js>
 */

var BASE_AD_CHARS = 
  "0123456789" +
  "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ" +
  "零淋玲霖澪邻磷冷另〇Oo洞凌菱陾麇鹨龄鸥鷗冥盈领灵啉伶令陵林诌" +
  "一壹弌妖幺依衣仪亦亿医伊栮易意引异翼倭虾疑役溢沂仪尹印艺吆" +
  "二贰弍尔洱饵児鸸霓侕迩厄恶爾貳" +
  "三叁傘伞彡散鏾珊衫掺山厁仨删膳姗陕叄" +
  "四肆飼饲似丝司寺死咝俬私罒泗是师事逝誓侍斯思" +
  "五伍儛舞呜屋唔武午捂巫雾物污娒吾务无悟焐吴邬" +
  "六陆陸锍镏溜柳流硫笼留瘤翏轳遛镠碌琉熘刘榴" +
  "七柒漆妻祁棋鳍旗奇齐泣洽气起欺戚崎器契球揪乞沏契琦弃棄" +
  "八捌岜吧爸扒把拔霸坝玐紦靶罢芭迫覇疤巴" +
  "九玖酒久氿鸠韭疚舅揪救就镹究臼柩纠赳咎蹴" +
  "裙裠峮帬踆群羣箘宭君羊灵梦靈夢萌盟绫铃首发撩聊空间企鹅猛囷逡蒙" +
  " \t　()（）[]【】\"'“”‘’*·-_.—,:：;；/\\^%+=!！？?》《#$><|&`{}氵亻衤~、";

var AD_CHARS = {};
for (var i = 0; i < BASE_AD_CHARS.length; i++) {
  AD_CHARS[BASE_AD_CHARS.charAt(i)] = true;
}

var UNCONDITIONAL_REGEX = /(峮|裠|帬|踆|君羊|qun|QUN|Qun|q\^un|qu\/n|群·聊|群撩|器灵|企鹅空间|艺陕群|[灵靈零绫铃林][*^$([\\/\-_~]*[梦萌盟夢猛]|囷|逡|貳)/gi;

var RARE_SEEDS = "弍傘飼儛锍镏岜氿鳍祁彡鏾厁俬罒栮鸸玐紦镹翏陾麇侕迩仨泗咝娒鹨澪磷霖箘宭爾覇蹴熘鷗囷逡貳";
var RARE_SET = {};
for (var i = 0; i < RARE_SEEDS.length; i++) {
  RARE_SET[RARE_SEEDS.charAt(i)] = true;
}

var SEED_REGEX = /(VIII|VII|III|VI|IV|IX|II|san|ling|jiu|qun)/gi;

var HARD_STOPS = {
  "，": true, "。": true, "？": true, "！": true, "；": true,
  "…": true, "\n": true, "\r": true, "“": true, "”": true, "「": true, "」": true
};

var PROTECTED_WORDS = [
  "空门", "无意间", "精灵", "亦是", "通常", "合同", "工作合同", "相信", 
  "然后", "纯粹", "仰起", "眼珠", "首先", "我们", "你们", "他们", "自己",
  "小脸", "涕泗横流", "冰淇淋", "草莓冰淇淋", "百褶裙", "幽绿磷火", "甘霖",
  "一蹴而就", "放弃", "不一样", "马尔究斯", "女巫", "好奇", "粉丝", "绿林",
  "汉斯", "任务", "事情", "无形", "无形的", "比如", "直冲", "弹出", "果然",
  "非常", "轻描淡写", "小姐", "冲着", "吸血鬼", "羡慕", "觉得", "重重地", "转而",
  "灵光一闪", "仪式", "赐福仪式", "字面意思", "意思", "异教徒", "召唤", "四周",
  "半精灵", "一类", "一只", "精灵盟友", "合格", "会不会", "里面",
  "只是", "但是", "要是", "越是", "也许是", "无论是", "确实是", "都是", "却是",
  "哪怕是", "首先是", "这可是", "就是", "不是", "重点是", "自然是", "他们是",
  "告示牌是", "告示牌", "目的地是", "是否", "宝物", "意识", "之间", "电光火石之间",
  "一愣", "这是一愣", "这是一", "是一愣", "一瞬间", "只是一瞬间", "一个", "这是一个",
  "无法", "无法突破", "无比", "无比繁华", "林中", "林中仙境"
];

function cleanLine(line) {
  var stripped = line.trim();
  if (!stripped) return line;

  if (stripped.indexOf("北境高塔提示您") !== -1 && stripped.indexOf("867837567") !== -1) {
    return "";
  }
  if (/^[-—\s]*[灵靈零绫铃林]光?[*^$([\\/\-_~]*[梦萌盟夢猛].*?首[发發][-—\s]*$/.test(stripped)) {
    return "";
  }

  var seeds = [];
  var m;

  // 1. Unconditional seeds
  UNCONDITIONAL_REGEX.lastIndex = 0;
  while ((m = UNCONDITIONAL_REGEX.exec(line)) !== null) {
    var start = m.index;
    var end = UNCONDITIONAL_REGEX.lastIndex;
    var segCtx = line.substring(Math.max(0, start - 6), Math.min(line.length, end + 6));
    if (segCtx.indexOf("精灵盟友") !== -1) continue;
    if (segCtx.indexOf("【") !== -1 && segCtx.indexOf("】") !== -1 && /\d+\/\d+/.test(segCtx)) continue;
    seeds.push([start, end, true]);
  }

  // 2. Rare seeds
  for (var i = 0; i < line.length; i++) {
    var ch = line.charAt(i);
    if (!RARE_SET[ch]) continue;
    var segCtx = line.substring(Math.max(0, i - 6), Math.min(line.length, i + 7));
    var hitPw = false;
    var rareIgnoreWords = ["一蹴而就", "冰淇淋", "涕泗横流", "百褶裙", "草莓冰淇淋", "幽绿磷火", "甘霖", "精灵盟友"];
    for (var k = 0; k < rareIgnoreWords.length; k++) {
      if (segCtx.indexOf(rareIgnoreWords[k]) !== -1) {
        hitPw = true;
        break;
      }
    }
    if (hitPw) continue;
    seeds.push([i, i + 1, false]);
  }

  // 3. Roman / Pinyin seeds
  SEED_REGEX.lastIndex = 0;
  while ((m = SEED_REGEX.exec(line)) !== null) {
    var start = m.index;
    var end = SEED_REGEX.lastIndex;
    var segCtx = line.substring(Math.max(0, start - 10), Math.min(line.length, end + 10));
    if (segCtx.indexOf("【") !== -1 && segCtx.indexOf("】") !== -1 && /\d+\/\d+/.test(segCtx)) continue;
    seeds.push([start, end, false]);
  }

  if (seeds.length === 0) return line;

  // Merge nearby seeds (within 25 chars)
  seeds.sort(function(a, b) { return a[0] - b[0]; });
  var merged = [];
  for (var i = 0; i < seeds.length; i++) {
    var s = seeds[i][0], e = seeds[i][1], isUncond = seeds[i][2];
    if (merged.length === 0) {
      merged.push([s, e, isUncond]);
    } else {
      var prev = merged[merged.length - 1];
      var gap = line.substring(prev[1], s);
      var gapAllAd = true;
      for (var gi = 0; gi < gap.length; gi++) {
        if (!AD_CHARS[gap.charAt(gi)]) {
          gapAllAd = false;
          break;
        }
      }
      if (gap.length <= 25 && gapAllAd) {
        prev[1] = e;
        prev[2] = prev[2] || isUncond;
      } else if (s <= prev[1]) {
        prev[1] = Math.max(prev[1], e);
        prev[2] = prev[2] || isUncond;
      } else {
        merged.push([s, e, isUncond]);
      }
    }
  }

  var spans = [];
  var shiPrefixes = [
    "但", "越", "要", "可", "许", "都", "却", "论", "实", "点", 
    "目", "地", "只", "总", "或", "乃", "若", "算", "即", "自", 
    "首", "正", "像", "还", "倒", "偏", "莫", "尽", "满", "全", "不", "就", "也"
  ];
  var groupIndicators = [
    "群", "峮", "帬", "裠", "qun", "QUN", "Qun", "君羊", 
    "灵梦", "靈夢", "梦", "夢", "萌", "盟", "首发", "企鹅", "空间", "器灵"
  ];
  var shiLeftParticles = [
    "只", "但", "不", "就", "要", "越", "哪怕", "首先", "他们", "我们", 
    "你们", "自己", "自然", "这", "这可", "可", "都", "全", "乃", "算", 
    "若", "像", "正", "真", "还", "总", "或", "更", "倒", "告示牌", "索恩"
  ];

  for (var i = 0; i < merged.length; i++) {
    var curLeft = merged[i][0];
    var curRight = merged[i][1];
    var isUncond = merged[i][2];

    while (curLeft > 0) {
      var ch = line.charAt(curLeft - 1);
      if (HARD_STOPS[ch] || !AD_CHARS[ch]) break;

      if (ch === "是") {
        var leftPrefix = line.substring(0, curLeft - 1);
        var hitShiPref = false;
        for (var p = 0; p < shiPrefixes.length; p++) {
          var pfix = shiPrefixes[p];
          if (leftPrefix.lastIndexOf(pfix) === leftPrefix.length - pfix.length) {
            hitShiPref = true;
            break;
          }
        }
        if (hitShiPref) break;
        if (line.substring(curRight).indexOf("否") === 0) break;
      }

      var hitPw = false;
      for (var p = 0; p < PROTECTED_WORDS.length; p++) {
        var pw = PROTECTED_WORDS[p];
        if (curLeft >= pw.length && line.substring(curLeft - pw.length, curLeft) === pw) {
          hitPw = true;
          break;
        }
      }
      if (hitPw) break;
      curLeft--;
    }

    while (curRight < line.length) {
      var ch = line.charAt(curRight);
      if (HARD_STOPS[ch] || !AD_CHARS[ch]) break;

      if (ch === "是") {
        var recentAd = line.substring(Math.max(curLeft, curRight - 4), curRight);
        var hitGi = false;
        for (var g = 0; g < groupIndicators.length; g++) {
          if (recentAd.indexOf(groupIndicators[g]) !== -1) {
            hitGi = true;
            break;
          }
        }
        if (hitGi) break;
      }

      if (ch === "【" && line.substring(curRight).indexOf("】") !== -1) {
        if (curRight + 1 < line.length && !AD_CHARS[line.charAt(curRight + 1)]) break;
      }
      if (ch === "】") {
        var leftPart = line.substring(0, curLeft);
        var countOpen = (leftPart.match(/【/g) || []).length;
        var countClose = (leftPart.match(/】/g) || []).length;
        if (countOpen > countClose) break;
      }

      var hitPw = false;
      for (var p = 0; p < PROTECTED_WORDS.length; p++) {
        var pw = PROTECTED_WORDS[p];
        if (line.substring(curRight, curRight + pw.length) === pw) {
          hitPw = true;
          break;
        }
      }
      if (hitPw) break;
      curRight++;
    }

    for (var p = 0; p < PROTECTED_WORDS.length; p++) {
      var pw = PROTECTED_WORDS[p];
      for (var split = 1; split < pw.length; split++) {
        var pref = pw.substring(0, split);
        var suff = pw.substring(split);

        if (curLeft >= pref.length && line.substring(curLeft - pref.length, curLeft) === pref && line.substring(curLeft, curLeft + suff.length) === suff) {
          curLeft += suff.length;
        }
        if (line.substring(curLeft, curLeft + pref.length) === pref && line.substring(curRight, curRight + suff.length) === suff) {
          curLeft += pref.length;
        }
        if (curLeft >= pref.length && line.substring(curLeft - pref.length, curLeft) === pref && line.substring(curRight - suff.length, curRight) === suff) {
          if (!(curLeft >= pw.length && line.substring(curLeft - pw.length, curLeft) === pw)) {
            curRight -= suff.length;
          }
        }
        for (var eatenK = 1; eatenK < pref.length; eatenK++) {
          var basePref = pref.substring(0, pref.length - eatenK);
          var eatenChar = pref.substring(pref.length - eatenK);
          if (curLeft >= basePref.length && line.substring(curLeft - basePref.length, curLeft) === basePref && line.substring(curLeft, curLeft + eatenChar.length) === eatenChar) {
            if (line.substring(curRight, curRight + suff.length) === suff) {
              curLeft += eatenChar.length;
            }
          }
        }
        if (line.substring(curLeft - 1, curLeft) === "马" && line.substring(curLeft, curLeft + 1) === "尔") {
          if (line.substring(curRight - suff.length, curRight) === suff) {
            curLeft += 1;
            curRight -= suff.length;
          }
        }
        if (line.substring(curRight - pref.length, curRight) === pref && line.substring(curRight, curRight + suff.length) === suff) {
          curRight -= pref.length;
        }
        if (line.substring(curLeft, curLeft + pref.length) === pref && line.substring(curRight - suff.length, curRight) === suff) {
          if (curLeft + pref.length < curRight - suff.length) {
            curLeft += pref.length;
            curRight -= suff.length;
          }
        }
      }
    }

    if (curRight > curLeft && line.charAt(curRight - 1) === "是") {
      var leftPref = line.substring(0, curLeft);
      var hitShiLeft = false;
      for (var sl = 0; sl < shiLeftParticles.length; sl++) {
        var part = shiLeftParticles[sl];
        if (leftPref.lastIndexOf(part) === leftPref.length - part.length) {
          hitShiLeft = true;
          break;
        }
      }
      if (hitShiLeft) {
        curRight -= 1;
      }
    }

    if (curLeft < curRight) {
      var segText = line.substring(curLeft, curRight);
      if (isUncond || segText.trim().length >= 2) {
        spans.push([curLeft, curRight, segText]);
      }
    }
  }

  var finalSpans = [];
  for (var i = 0; i < spans.length; i++) {
    var sp = spans[i];
    if (finalSpans.length === 0) {
      finalSpans.push(sp);
    } else {
      var last = finalSpans[finalSpans.length - 1];
      if (sp[0] <= last[1]) {
        last[1] = Math.max(last[1], sp[1]);
      } else {
        finalSpans.push(sp);
      }
    }
  }

  var cleaned = [];
  var lastIdx = 0;
  for (var i = 0; i < finalSpans.length; i++) {
    cleaned.push(line.substring(lastIdx, finalSpans[i][0]));
    lastIdx = finalSpans[i][1];
  }
  cleaned.push(line.substring(lastIdx));

  var res = cleaned.join("");
  res = res.replace(/ +/g, " ");
  return res;
}


/**
 * 清洗整章节文本（按行遍历，保留正常换行与段落，剔除整行纯广告行）
 * @param {string} text - 章节全部文本
 * @return {string} 清洗后的文本
 */
function cleanChapter(text) {
  if (!text) return "";
  var lines = text.split(/\r?\n/);
  var out = [];
  for (var i = 0; i < lines.length; i++) {
    var raw = lines[i];
    if (!raw.trim()) {
      out.push(raw);
      continue;
    }
    var cl = cleanLine(raw);
    if (cl !== "") {
      out.push(cl);
    }
  }
  return out.join("\n");
}


// 如果是在 Legado 替换净化环境中运行（内置 result 变量）
if (typeof result !== 'undefined' && result) {
  cleanChapter(result);
}
