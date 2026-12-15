// 裸代码块的语言识别，移植自桌面端 code_language_detect.dart（任务 28ak）。
//
// 只用于渲染：识别结果不写回 Markdown、不落盘，猜错的代价止于颜色。做法是一张打分
// 表——每门语言一组特征正则带权重，命中即加分（同一条只算一次），外加一组「一票否决」
// 反特征。判定偏严：分数要过 minScore、且比第二名多出 margin 才认，否则退回纯文本。

const MIN_SCORE = 8;
const MARGIN = 3;
const CJK = /[\u4e00-\u9fff]/;
const COMMENT_TAIL = /(\/\/|#|\/\*|\*|--|;)\s*\S*[\s\S]*$/;

// 语言 → 特征表 [source, weight, ignoreCase?]。键名跟围栏语言同一套命名。
const SIGNATURES = {
  'objective-c': [
    ['@implementation\\b', 10], ['@interface\\b', 9], ['@protocol\\b', 8],
    ['@property\\s*\\(', 8], ['^\\s*@end\\b', 8],
    ['^\\s*[-+]\\s*\\(\\s*\\w[\\w\\s*<>,]*\\)\\s*\\w', 7],
    ['@"', 6], ['\\bNS[A-Z]\\w+', 5], ['#import\\s*[<"]', 5],
    ['\\[\\[\\w+\\s+alloc\\]', 5],
    ['\\b(nonatomic|instancetype|nullable|IBOutlet|IBAction)\\b', 5],
    ['\\[\\w+ \\w+:', 3], ['\\b(nil|YES|NO)\\b', 2]
  ],
  swift: [
    ['\\bfunc\\s+\\w+\\s*[(<]', 7], ['\\boverride\\s+func\\b', 7],
    ['\\bguard\\s+(let|var|!)', 7], ['\\bif\\s+let\\b', 5],
    ['@(IBOutlet|IBAction|objc|State|Published|escaping|MainActor)\\b', 5],
    ['\\bextension\\s+\\w+\\s*:', 4],
    ['\\b(let|var)\\s+\\w+\\s*:\\s*\\[?[A-Z]', 4],
    ['->\\s*[A-Z\\[(]', 3], ['\\bstruct\\s+\\w+\\s*:\\s*View\\b', 5],
    ['\\?\\?', 2], ['\\b(let|var)\\s+\\w+\\s*=', 2]
  ],
  kotlin: [
    ['\\bfun\\s+\\w+\\s*[(<]', 8], ['\\bdata\\s+class\\b', 8],
    ['\\bcompanion\\s+object\\b', 8],
    ['\\b(override|suspend|private|internal)\\s+fun\\b', 7],
    ['@Composable\\b', 6], ['\\bval\\s+\\w+\\s*[:=]', 4],
    ['\\?\\.let\\s*\\{', 5], ['\\?:', 3], ['\\bobject\\s*:\\s*\\w+', 3],
    ['\\b(lateinit|by lazy)\\b', 5], [':\\s*Unit\\b', 4]
  ],
  java: [
    ['\\bpublic\\s+static\\s+void\\s+main\\b', 10],
    ['^\\s*import\\s+(java|javax|android|androidx)\\.', 9],
    ['^\\s*package\\s+[\\w.]+;', 6], ['@Override\\b', 4],
    ['System\\.out\\.print', 6],
    ['\\bpublic\\s+(final\\s+|abstract\\s+)?class\\s+\\w+', 5],
    ['\\b(private|public|protected)\\s+(final\\s+)?[A-Z]\\w*(<[^>]*>)?\\s+\\w+\\s*[;=]', 4],
    ['\\bnew\\s+[A-Z]\\w*\\s*\\(', 3], ['\\b(implements|extends)\\s+[A-Z]', 3],
    ['\\bString\\[\\]', 4], ['\\bvoid\\s+\\w+\\s*\\([^)]*\\)\\s*\\{', 2]
  ],
  dart: [
    ['Widget\\s+build\\s*\\(\\s*BuildContext', 10],
    ["^\\s*import\\s+'package:", 8],
    ['\\bextends\\s+(StatelessWidget|StatefulWidget|State<)', 9],
    ['\\b(late|final)\\s+\\w+(<[^>]*>)?\\s+\\w+\\s*[;=]', 4],
    ['\\bFuture<\\w+>', 5], ['\\bsetState\\s*\\(', 6],
    ['\\bconst\\s+[A-Z]\\w*\\s*\\(', 3], ['@override\\b', 4],
    ['\\bdebugPrint\\s*\\(', 5]
  ],
  javascript: [
    ['\\b(const|let)\\s+\\w+\\s*=', 4], ['\\bfunction\\s*\\w*\\s*\\(', 4],
    ['=>\\s*[({]', 4], ['\\b(module\\.exports|require\\s*\\()', 7],
    ['console\\.(log|warn|error)\\s*\\(', 6], ['\\b(document|window)\\.\\w+', 6],
    ['\\bexport\\s+(default|const|function)\\b', 4], ['\\basync\\s+function\\b', 4],
    ['\\bawait\\s+\\w+', 2], ['===|!==', 4], ['\\bJSON\\.(parse|stringify)\\b', 4]
  ],
  typescript: [
    [':\\s*(string|number|boolean|void|any|unknown|never)\\b', 9],
    ['\\binterface\\s+\\w+\\s*(extends\\s+\\w+\\s*)?\\{', 8],
    ['\\btype\\s+\\w+\\s*=', 7], ['\\benum\\s+\\w+\\s*\\{', 7],
    ['\\b(public|private|protected|readonly)\\s+\\w+\\s*[:?]', 7],
    ['\\bas\\s+[A-Z]\\w*', 3],
    ['@(Injectable|Component|NgModule|Input|Output)\\s*\\(', 6],
    ['\\bimplements\\s+[A-Z]', 3], ['\\b(const|let)\\s+\\w+\\s*:\\s*\\w', 6],
    ['\\bexport\\s+(interface|type|enum)\\b', 6],
    ['\\b(const|let)\\s+\\w+\\s*=', 2], ['=>\\s*[({]', 2]
  ],
  tsx: [
    ['className=', 7], ['<\\/?[A-Z]\\w*[\\s/>]', 7],
    ['\\buse(State|Effect|Memo|Callback|Ref)\\s*\\(', 7],
    [':\\s*(string|number|boolean|void|any)\\b', 6],
    ['\\b(interface|type)\\s+\\w+(Props|State)\\b', 7],
    ['React\\.\\w+', 5], ['=>\\s*\\(\\s*<', 6]
  ],
  jsx: [
    ['className=', 6], ['<\\/?[A-Z]\\w*[\\s/>]', 6],
    ['\\buse(State|Effect|Memo|Callback|Ref)\\s*\\(', 6],
    ['import\\s+React', 6], ['=>\\s*\\(\\s*<', 5]
  ],
  html: [
    ['<!DOCTYPE\\s+html', 10], ['<html[\\s>]', 9],
    ['<(head|body|main|nav|footer|section)[\\s>]', 6], ['<meta\\s+', 5],
    ['<(div|span|p|a|ul|li|img|button)\\s+[\\w-]+=', 4],
    ['<\\/(div|span|p|a|ul|li|body|html)>', 4], ['<script[\\s>]|<link\\s+', 4]
  ],
  css: [
    ['^\\s*[.#]?[\\w-]+(\\s*[,>+~]\\s*[.#]?[\\w-]+)*\\s*\\{', 5],
    ['^\\s*[\\w-]+\\s*:\\s*[^;{]+;', 4], ['@media\\b', 7], ['!important', 6],
    ['--[\\w-]+\\s*:', 5], [':\\s*-?\\d+(\\.\\d+)?(px|rem|em|vh|vw|%)\\s*;', 5],
    ['\\b(rgba?|var|calc|linear-gradient)\\s*\\(', 5],
    ['^\\s*[.#][\\w-]+:(hover|focus|active|before|after)', 5]
  ],
  scss: [
    ['^\\s*\\$[\\w-]+\\s*:', 10], ['@(mixin|include|extend|use|forward)\\b', 10],
    ['^\\s*&(:|\\.|\\s|__|-)', 8], ['#\\{\\$?[\\w-]+\\}', 8], ['@media\\b', 3],
    ['^\\s*[\\w-]+\\s*:\\s*[^;{]+;', 2]
  ],
  json: [
    ['^\\s*[{\\[]', 3], ['"\\w[\\w-]*"\\s*:', 6],
    [':\\s*(true|false|null)\\s*[,}\\]]', 5],
    ['^\\s*"\\w[\\w-]*"\\s*:\\s*[{\\["\\d]', 5], ['\\}\\s*,?\\s*$', 2]
  ],
  yaml: [
    ['^---\\s*$', 7], ['^[\\w-]+:\\s*$', 6], ['^\\s{2,}[\\w-]+:\\s*\\S', 5],
    ['^\\s*-\\s+[\\w"\\[{]', 4], ['^\\s*#\\s', 2], ['^[\\w-]+:\\s+\\S', 4]
  ],
  shell: [
    ['^#!\\s*/(usr/)?bin/(env\\s+)?(ba|z)?sh', 10], ['\\$\\{?\\w+\\}?', 4],
    ['^\\s*(sudo|apt|apt-get|brew|npm|yarn|pnpm|pip|git|cd|ls|mkdir|rm|cp|mv|curl|wget|echo|export|chmod|source)\\s', 6],
    ['2>&1|>\\s*/dev/null', 7], ['\\|\\s*(grep|awk|sed|xargs|head|tail|wc)\\b', 7],
    ['^\\s*if\\s+\\[\\[?\\s', 7], ['^\\s*(fi|done|esac)\\s*$', 7], ['&&\\s*\\\\?$', 3]
  ],
  python: [
    ['^\\s*def\\s+\\w+\\s*\\(.*\\)\\s*(->.*)?:', 9],
    ['^\\s*from\\s+[\\w.]+\\s+import\\b', 9], ['if\\s+__name__\\s*==', 10],
    ['^\\s*class\\s+\\w+(\\(\\w*\\))?\\s*:', 6], ['\\bself\\.\\w+', 6],
    ['^\\s*(elif|else)\\s*:', 6], ['^\\s*import\\s+\\w+\\s*$', 3],
    ['\\bprint\\s*\\(', 2], ['\\bNone\\b|\\bTrue\\b|\\bFalse\\b', 3],
    ['^\\s*@\\w+\\s*$', 2], ['f"[^"]*\\{', 5]
  ],
  go: [
    ['^\\s*package\\s+\\w+\\s*$', 8],
    ['\\bfunc\\s+(\\(\\w+\\s+\\*?\\w+\\)\\s*)?\\w+\\s*\\(', 7],
    ['\\berr\\s*!=\\s*nil\\b', 10], [':=', 6],
    ['\\bfmt\\.(Print|Sprint|Errorf)', 8], ['^\\s*import\\s+\\(', 6],
    ['\\bmake\\((map|\\[\\])', 5], ['\\bdefer\\s+\\w', 6]
  ],
  sql: [
    ['\\bselect\\b[\\s\\S]*\\bfrom\\b', 10, true], ['\\binsert\\s+into\\b', 9, true],
    ['\\b(create|alter|drop)\\s+(table|index|view)\\b', 9, true],
    ['\\b(group|order)\\s+by\\b', 6, true],
    ['\\b(inner|left|right|outer)\\s+join\\b', 7, true], ['\\bwhere\\b', 3, true]
  ],
  cpp: [
    ['\\bstd::', 10], ['#include\\s*<(iostream|vector|string|memory|map)>', 9],
    ['\\b(namespace|template)\\s*[<\\w]', 7], ['\\bnullptr\\b', 7],
    ['\\b(cout|cerr)\\s*<<', 8], ['\\bint\\s+main\\s*\\(', 4],
    ['\\b\\w+::\\w+\\s*\\(', 5]
  ],
  c: [
    ['#include\\s*<\\w+\\.h>', 7], ['\\bprintf\\s*\\(', 5],
    ['\\bint\\s+main\\s*\\(', 5], ['\\b(struct|typedef)\\s+\\w+\\s*\\{', 4],
    ['\\b(malloc|free|sizeof)\\s*\\(', 6], ['\\bNULL\\b', 3], ['\\bvoid\\s*\\*', 3]
  ]
};

const VETOES = {
  swift: ['\\bfun\\s+\\w+\\s*[(<]', '@implementation\\b', '#import\\s*[<"]'],
  kotlin: ['\\bfunc\\s+\\w+\\s*[(<]', '@implementation\\b', '#import\\s*[<"]'],
  'objective-c': ['\\bfunc?\\s+\\w+\\s*[(<]', '\\bstd::'],
  java: ['#(import|include|define)\\b', '</\\w+>', '\\bfunc?\\s+\\w+\\s*[(<]'],
  dart: ['#(import|include)\\b', '\\bfun\\s+\\w+\\s*\\(', '\\bstd::'],
  javascript: [
    ':\\s*(string|number|boolean|void|any|unknown|never)\\b',
    '^\\s*(export\\s+)?(interface|enum)\\s+\\w+',
    '^\\s*(public|private|protected|readonly)\\s+\\w+\\s*[:?]'
  ],
  css: ['\\$[\\w-]+', '@(mixin|include|extend|use|forward)\\b', '^\\s*&'],
  json: ['^\\s*(//|/\\*|#)', ';\\s*$', "'[^']*'\\s*[,:]", '\\bfunction\\b'],
  yaml: ['^\\s*[{\\[]', ';\\s*$'],
  c: ['\\bstd::', '@(interface|implementation)\\b', '\\bnamespace\\s+\\w+'],
  cpp: ['@(interface|implementation|property)\\b'],
  python: ['^\\s*(public|private)\\s+\\w+', '@(interface|implementation)\\b'],
  go: ['@(interface|implementation)\\b', '\\bstd::']
};

const cache = new Map();
function compile(source, ignoreCase) {
  const key = `${ignoreCase ? 'i' : ''}${source}`;
  let re = cache.get(key);
  if (!re) {
    re = new RegExp(source, ignoreCase ? 'mi' : 'm');
    cache.set(key, re);
  }
  return re;
}

export function looksLikeCode(source) {
  const lines = source.split('\n').filter(line => line.trim().length > 0);
  if (!lines.length) return false;
  const bare = lines
    .map(line => line.replace(COMMENT_TAIL, ''))
    .filter(line => line.trim().length > 0);
  if (!bare.length) return false;
  return bare.filter(line => CJK.test(line)).length * 2 <= bare.length;
}

function vetoed(language, source) {
  for (const pattern of VETOES[language] || []) {
    if (compile(pattern, false).test(source)) return true;
  }
  return false;
}

export function detectLanguage(source) {
  if (!looksLikeCode(source)) return null;
  let best = '';
  let bestScore = 0;
  let second = 0;
  for (const [language, sigs] of Object.entries(SIGNATURES)) {
    if (vetoed(language, source)) continue;
    let score = 0;
    for (const [pattern, weight, ignoreCase] of sigs) {
      if (compile(pattern, Boolean(ignoreCase)).test(source)) score += weight;
    }
    if (score > bestScore) {
      second = bestScore;
      best = language;
      bestScore = score;
    } else if (score > second) {
      second = score;
    }
  }
  if (bestScore < MIN_SCORE || bestScore - second < MARGIN) return null;
  return best;
}
