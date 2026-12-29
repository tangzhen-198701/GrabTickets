// extension/detect.js
var ignored = [
  "script",
  "style",
  "noscript",
  "template",
  "input",
  "textarea",
  "select",
  "[contenteditable]",
  "[hidden]",
  "[inert]",
  '[aria-hidden="true"]',
  "nav",
  "header",
  "footer",
  "aside",
  '[role="navigation"]',
  '[role="menu"]',
  ".nav",
  ".menu",
  ".header",
  ".footer",
  ".side-menu",
  '[id*="passenger" i]',
  '[class*="passenger" i]',
  '[id*="traveller" i]',
  '[class*="traveller" i]',
  '[id*="identity" i]',
  '[class*="identity" i]',
  "#buyer-list",
  "#queryLeftTable"
].join(",");
var control = 'a, button, [role="button"], .btn, .btn92s, .btn92r';
var hints = [
  "支付",
  "付款",
  "订单",
  "席位",
  "登录",
  "登陆",
  "会话",
  "核验",
  "验证",
  "滑块",
  "排队",
  "占座",
  "出票",
  "提交",
  "订票",
  "购票",
  "倒计时",
  "剩余",
  "请在",
  "请您在",
  "查到",
  "预付",
  "核对信息",
  "余票不足",
  "没有足够的票",
  "已过期",
  "已取消",
  "继续查询",
  "查询备选日期",
  "操作频率过快",
  "请求频繁",
  "访问过于频繁",
  "请求超时",
  "网络异常"
];
var statusText = "string-length(.) <= 130 and (" + hints.map((word) => `contains(., "${word}")`).join(" or ") + ")";
var clockText = 'string-length(.) <= 16 and not(translate(normalize-space(.),"0123456789:：分秒钟 ",""))';
var inlineTime = `./text()[(${statusText}) or (${clockText})] | ./*[self::span or self::strong or self::em or self::time or self::b or self::i]/text()[${clockText} or contains(.,"剩余") or contains(.,"倒计时")]`;
function visible(el) {
  return el && !el.closest('[hidden], [inert], [aria-hidden="true"]') && el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && [...el.getClientRects()].some((box) => box.width > 0 && box.height > 0);
}
var loginPanel = 'dialog[open],[role="dialog"],[role="alert"],[role="alertdialog"],[aria-modal="true"],.dhtmlx_window_active,.dhxwin_active,.dhtmlwindow,.modal,.dialog,.up-box';
var signInLabel = /^(?:请|立即|账号)?登[录陆]$/;
function onPage(el) {
  const win = el.ownerDocument.defaultView;
  return [...el.getClientRects()].some((r) => r.width > 0 && r.height > 0 && r.right + win.scrollX > 0 && r.bottom + win.scrollY > 0);
}
function loginHeader(doc2 = document) {
  const user = doc2.querySelector("#login_user");
  if (visible(user) && onPage(user)) {
    const label = user.innerText.replace(/\s/g, "");
    if (signInLabel.test(label)) return "out";
    if (label && !/登录|登陆|注册|加载/.test(label)) return "in";
  }
  const links = doc2.body.querySelectorAll("#J-header-login a,#J-header-login button,header a,header button,#login_out");
  for (const el of links) {
    if (!visible(el) || !onPage(el)) continue;
    const label = el.innerText.replace(/\s/g, "");
    if (/^退出(?:登[录陆])?$/.test(label)) return "in";
    if (el.closest("#J-header-login") && signInLabel.test(label)) return "out";
  }
  return "";
}
function readTimer(doc2, el, text3) {
  if (!/支付|付款|剩余|倒计时|请您?在/.test(text3)) return null;
  if (!el.childElementCount && /^(?:支付|付款)?(?:倒计时|剩余时间|剩余支付时间)[:：]?$/.test(text3)) {
    el = el.parentElement;
  }
  if (el?.childElementCount && el.childElementCount <= 10) {
    const parts = doc2.evaluate(inlineTime, el, null, doc2.defaultView.XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
    text3 = "";
    for (let i = 0; i < parts.snapshotLength; i++) {
      const part = parts.snapshotItem(i);
      if (!part.parentElement.matches(ignored) && visible(part.parentElement)) text3 += part.data;
    }
    text3 = text3.replace(/\s/g, "");
  }
  const time = text3.match(/(?:^|\D)(\d{1,2})(?:[:：]|分(?:钟)?)(\d{1,2})秒?/);
  if (!time || !/支付|付款/.test(text3) || /开售|起售/.test(text3)) return null;
  return Number(time[1]) * 60 + Number(time[2]);
}
function detectPage(doc2 = document, details) {
  const { origin, pathname } = doc2.location;
  if (origin !== "https://kyfw.12306.cn" || !doc2.body || !/^\/otn\/(?:leftTicket\/|confirmPassenger\/|payOrder\/|order\/|login\/|resources\/login\.html|view\/(?:train_order|order|pay|payment|train_pay|login)[\w-]*\.html)/i.test(pathname)) return null;
  const signals = doc2.evaluate(`.//text()[${statusText}]`, doc2.body, null, doc2.defaultView.XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
  const header = loginHeader(doc2);
  if (details) details.signedIn = header === "in";
  let login = header === "out" ? "header" : "";
  let failed2 = false, excluded = false, queuing = false, paid = false;
  let locked = false, payButton = false, deadline2 = false, expired = false, querying = false;
  for (let i = 0; i < signals.snapshotLength; i++) {
    const node = signals.snapshotItem(i);
    const el = node.parentElement;
    if (el.closest(ignored) || !visible(el)) continue;
    const action2 = el.closest(control);
    if (el.closest("td, th") && !action2) continue;
    const text3 = node.data.replace(/\s/g, "").replaceAll("登陆", "登录");
    if (/^(?:身份核验提醒|手机验证提醒|选择验证方式|安全验证|滑动验证|短信验证|请完成验证|验证码错误)$|请.{0,8}(?:拖动滑块|完成(?:身份|安全|人脸|滑动|短信|人工)(?:验证|核验)|进行(?:身份|人脸)核验|输入(?:短信)?验证码)/.test(text3)) return "verify";
    if (/登录|会话/.test(text3) && onPage(el)) {
      if (/请您?重新登录|(?:登录状态|登录|会话)(?:已(?:经)?)?(?:超时|过期|失效)/.test(text3)) {
        login = "expired";
      } else if (/^(?:欢迎登录12306|请登录(?:关闭)?|扫码登录|账号登录|立即登录)$|请您?先登录/.test(text3)) {
        if (el.closest(loginPanel) || text3 === "请登录关闭") {
          if (login !== "expired") login = "dialog";
        } else if (!login && header !== "in") login = "prompt";
      }
    }
    if (/秒后(?:继续查询|开始查询备选日期)/.test(text3)) querying = true;
    if (/操作频率过快|请求频繁|访问过于频繁|请求超时|网络异常/.test(text3)) failed2 = true;
    if (/^(?:候补订单|候补购票)$|候补预付|候补订单(?:已|预|支)|预付票款|预付款|预支付|已查到车票|查到有票车次|核对信息|确认订单信息|稍后系统将自动提交/.test(text3) && !action2) excluded = true;
    if (/排队失败|出票失败|(?:提交订单|订单提交|购票|订票|占座|支付)(?:已)?(?:失败|不成功)|余票不足(?=[。，！!,]|$)|没有足够的票|您有未完成的订单/.test(text3)) failed2 = true;
    if (/^(?:已过期|已取消)$|(?:订单|支付|付款|席位)(?:时间)?(?:已|已经)?(?:失效|取消|过期|超时|释放)|支付时间已到/.test(text3)) expired = true;
    if (/车票购买排队中|正在(?:为您)?(?:排队|占座|提交订单)|订单(?:正在)?(?:排队|提交中)|订单已(?:经)?提交[，,]?系统正在处理中|^排队中/.test(text3)) queuing = true;
    if (!action2 && /^(?:(?:恭喜您|恭喜|您的订单|订单)[，,！!]?)?(?:已支付成功|支付成功|付款成功|已完成支付|订单已支付|购票成功|出票成功)(?:[，,！!]购票成功)?[。！!]*$/.test(text3)) paid = true;
    if (/席位已(?:经|成功)?锁定|已(?:成功)?锁定席位|订单(?:已)?提交成功|订单(?:状态[:：]?)?待支付|^订票成功/.test(text3)) locked = true;
    if (action2 && !action2.matches(':disabled, .disabled, .btn-disabled, [aria-disabled="true"]') && /^(?:(?:立即|网上|在线|去|继续|确认|现在|重新)支付|立即付款)$/.test(text3)) payButton = true;
    const remaining = readTimer(doc2, el, text3);
    if (remaining === 0) expired = true;
    if (remaining > 0) deadline2 = true;
  }
  if (login) {
    if (details) details.loginReason = login;
    return "login";
  }
  if (failed2) return "error";
  if (expired || excluded) return null;
  if (queuing) return "submitting";
  if (paid) return "paid";
  if (payButton && (locked || deadline2) || locked && deadline2) return "payment";
  if (querying) return "querying";
  return null;
}

// extension/results.js
var byId = (id) => document.getElementById(id);
var shown = (el) => !!el && !el.closest('[hidden],[inert],[aria-hidden="true"]') && el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && [...el.getClientRects()].some((rect) => rect.width > 0 && rect.height > 0);
var text = (el) => (el?.innerText || "").replace(/\s+/g, "");
var actionable = (el, name) => shown(el) && text(el) === name && el.matches('button,a,[role="button"]') && !el.closest(':disabled,[disabled],[aria-disabled="true"],[aria-busy="true"],.disabled,.btn-disabled,[class*="-disabled"]') && getComputedStyle(el).pointerEvents !== "none";
var failed = (error) => ({ ok: false, error });
var unexpected = "查票页状态异常，请检查官网。";
function readTrip() {
  try {
    if (location.origin !== "https://kyfw.12306.cn" || !/^\/otn\/leftTicket\/init\/?$/.test(location.pathname)) return null;
    const field = (id) => {
      const input = byId(id);
      return shown(input) ? input.value.trim() : "";
    };
    const from = field("fromStationText"), to = field("toStationText"), date = field("train_date");
    if (!from || !to || from === to || ["出发地", "目的地", "简拼/全拼/汉字"].some((t) => t === from || t === to)) return null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date) return null;
    return { from, to, date };
  } catch {
    return null;
  }
}
function conflicts(plan) {
  const current2 = readTrip();
  if (!current2 || !["from", "to", "date"].every((k) => plan?.[k] === current2[k])) return "出发站、到达站或日期不符，请重新核对。";
  if (!navigator.onLine) return "网络已断开，请检查连接。";
  if (loginHeader() === "out") return "请先在官网登录。";
  if (byId("wf")?.checked || byId("sf2")?.checked) return "请使用单程普通票查询。";
  if (["query_ticket", "stop_query", "stop_query_ticket"].map(byId).some((el) => shown(el) && /^(停止查询|停止自动查询|停止|暂停查询|取消查询)$/.test(text(el)))) {
    return "官网正在查询，请先核对当前任务。";
  }
  if ([...document.querySelectorAll('[role="dialog"],dialog[open],[aria-modal="true"],.dhtmlx_window_active')].some(shown)) {
    return "官网有待处理的弹窗，请手动核对。";
  }
  if (visibleMessage(["网络异常", "网络连接失败", "请求超时", "网络繁忙", "请求频繁", "操作频率过快", "访问过于频繁", "请完成安全验证", "请拖动滑块"])) {
    return "官网提示网络异常、访问受限或需要验证，请手动处理。";
  }
  for (const box of document.querySelectorAll("input[type=checkbox]:checked")) {
    const words = [...box.labels].map(text);
    words.push(box.nextSibling?.textContent?.trim(), box.getAttribute("aria-label"), box.title);
    if (/^(?:auto_?(?:submit(?:order)?|query(?:_ticket)?)|part(?:ial)?_?submit)$/i.test(box.id) || words.some((s) => /^(?:自动提交|自动查询|余票不足时部分提交)/.test(s))) {
      return "官网已勾选自动查询或提交选项，请先取消以免重复操作。";
    }
  }
  return "";
}
// Preserve normal page click handlers. A blank javascript: link has no useful
// navigation target and its default navigation can produce an extension CSP error.
function clickPageControl(button) {
  if (!button.matches("a[href]") || !/^javascript:\s*;?$/i.test(button.getAttribute("href").trim())) {
    button.click();
    return;
  }
  const cancelEmptyNavigation = (event) => {
    if (event.target === button) event.preventDefault();
  };
  window.addEventListener("click", cancelEmptyNavigation);
  try {
    button.click();
  } finally {
    window.removeEventListener("click", cancelEmptyNavigation);
  }
}
function clickQuery(plan) {
  try {
    const error = conflicts(plan);
    if (error) return failed(error);
    const button = byId("query_ticket");
    if (!actionable(button, "查询")) return failed("官网查询按钮不可用，请检查网页提示。");
    clickPageControl(button);
    return { ok: true };
  } catch {
    return failed(unexpected);
  }
}
var seatColumns = {
  SWZ: ["商务座", "特等座"],
  TZ: ["特等座"],
  ZY: ["一等座"],
  ZE: ["二等座", "二等包座"],
  GR: ["高级软卧"],
  RW: ["软卧", "动卧", "一等卧"],
  YW: ["硬卧", "二等卧"],
  RZ: ["软座"],
  YZ: ["硬座"],
  WZ: ["无座"]
};
var knownSeats = /* @__PURE__ */ new Set([...Object.values(seatColumns).flat(), "优选一等座"]);
function headingNames(label) {
  const compact = label.replace(/[\s/／]/g, "");
  if (knownSeats.has(compact)) return [compact];
  return Object.values(seatColumns).find((group) => group.join("") === compact) || [];
}
function seatInfo(cell, header, train) {
  const key = cell.id.split("_", 1)[0].toUpperCase();
  const sources = [];
  if (Object.hasOwn(seatColumns, key)) sources.push(seatColumns[key]);
  for (const label of [text(header), cell.getAttribute("data-seat")]) {
    if (label) sources.push(headingNames(label));
  }
  const aria = (cell.getAttribute("aria-label") || "").replace(/\s+/g, "");
  let quantity;
  if (/次列车|票价|余票/.test(aria)) {
    const info = aria.match(/^([A-Z]?\d{1,5})次列车[，,]([^，,]+?)(?:票价\d+(?:\.\d+)?元)?[，,]余票[：:]?(有|无|候补|--|\d+张?)[。.]?$/);
    if (!info || train && info[1] !== train) return { names: [] };
    sources.push(headingNames(info[2]));
    quantity = info[3].replace(/张$/, "");
  }
  const names = (sources[0] || []).filter((name) => sources.every((group) => group.includes(name)));
  return { names, quantity };
}
function headers(body) {
  const row = body.closest("table")?.tHead?.rows[0];
  if (!row || !shown(row)) return [];
  return [...row.cells].flatMap((cell) => Array(cell.colSpan).fill(cell));
}
function stationNames(row) {
  const nodes = [...row.querySelectorAll(".cdz strong")].filter(shown);
  if (nodes.length === 2) return nodes.map(text);
  const from = row.querySelector(".start-s"), to = row.querySelector(".end-s");
  return shown(from) && shown(to) ? [text(from), text(to)] : [];
}
// Read once when the user opens the picker. These rows are suggestions only.
// Booking still requires a fresh result for the exact chosen station pair.
function trainOptions() {
  const trip = readTrip();
  if (!trip || resultDateChanged(trip.date)) return failed("请先在官网查询当前日期的余票。");
  const body = byId("queryLeftTable");
  if (!shown(body) || emptyMessage()) return failed("请先在官网点击“查询”，再打开车次多选。");
  const options = [], seen = new Set();
  for (const row of body.querySelectorAll(":scope > tr")) {
    if (!shown(row)) continue;
    const numbers = [...row.querySelectorAll(".number")].filter(shown);
    if (numbers.length !== 1) continue;
    const train = text(numbers[0]).toUpperCase();
    const [from,to] = stationNames(row);
    if (!/^[A-Z]?\d{1,5}$/.test(train) || ![from,to].every(validStation) || from === to) continue;
    const key = JSON.stringify([train,from,to]);
    if (seen.has(key)) continue;
    seen.add(key);
    const time = [...row.querySelectorAll(".start-t,.cds strong,.cds span")].filter(shown)
      .map(text).find(value => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value)) || "";
    options.push({train,from,to,time});
  }
  return {ok:true,trip,options};
}
function validStation(name) {
  return typeof name === "string" && /^[\p{Script=Han}A-Za-z0-9·（）()-]{1,30}$/u.test(name);
}
var reasons = [
  "未识别到可见车次，请检查筛选条件。",
  "未找到指定车次，请检查车次和筛选条件。",
  "无法核对车次的出发站和到达站。",
  "无法唯一识别该车次的乘车区间。",
  "未识别到指定席别列，或列标题与标签不符。",
  "指定席别的余票尚未更新。",
  "指定席别的余票显示不明确。",
  "指定席别显示“--”，该区间未显示可售票。",
  "指定席别暂无余票。",
  "指定席别显示候补，未点击预订或加入候补。",
  "指定席别的余票不足以覆盖全部乘车人。",
  "有余票，但未找到唯一可用的预订按钮。"
];
function rejectionReason(plan, { step, train, seat }) {
  const fallback = reasons[step];
  if (!train || !plan.trains.includes(train) || !/^[A-Z]?\d{1,5}$/.test(train)) return fallback;
  if (step === 2 || step === 3) return train + " " + fallback;
  if (!knownSeats.has(seat)) return fallback;
  return train + " " + (fallback.startsWith("指定席别") ? fallback.replace("指定席别", seat) : seat + "，" + fallback);
}
function seatStatus(row, header, train, seat, count) {
  const cells = [...row.cells];
  const aligned = header.length === cells.reduce((n, c) => n + c.colSpan, 0);
  let col = 0;
  const hits = [];
  for (const cell2 of cells) {
    const heading = aligned && header[col];
    col += cell2.colSpan;
    if (cell2.colSpan !== 1 || !shown(cell2)) continue;
    const { names, quantity: quantity2 } = seatInfo(cell2, heading, train);
    if (names.includes(seat)) hits.push({ cell: cell2, quantity: quantity2 });
  }
  if (hits.length !== 1) return 4;
  const { cell, quantity } = hits[0];
  if (previous.has(row) && !updated.get(row)?.has(cell)) return 5;
  const visible3 = cell.innerText.trim();
  if (visible3 && quantity !== void 0 && visible3 !== quantity) return 6;
  const value = visible3 || quantity;
  if (value === "有") return null;
  if (value === "--") return 7;
  if (value === "候补") return 9;
  if (/^(无|0)$/.test(value)) return 8;
  if (!/^[1-9]\d*$/.test(value)) return 6;
  return Number(value) >= count ? null : 10;
}
function resultDateChanged(date) {
  const summary2 = byId("sear-result1") || byId("sear-result");
  if (!shown(summary2)) return false;
  const actual = text(summary2).match(/(?:^|[（(])(?:(\d{4})年)?(\d{1,2})月(\d{1,2})日/);
  if (!actual) return false;
  const [year, month, day] = date.split("-").map(Number);
  return actual[1] && +actual[1] !== year || +actual[2] !== month || +actual[3] !== day;
}
function visibleMessage(phrases) {
  const needle = ".//text()[string-length(.) < 120 and (" + phrases.map((phrase) => 'contains(.,"' + phrase + '")').join(" or ") + ")]";
  const result = document.evaluate(needle, document.body, null, XPathResult.ORDERED_NODE_SNAPSHOT_TYPE, null);
  for (let i = 0; i < result.snapshotLength; i++) {
    const el = result.snapshotItem(i).parentElement;
    if (shown(el)) return el;
  }
  return null;
}
var emptyMessage = () => visibleMessage([
  "没有符合筛选条件的车次",
  "没有查询到符合条件的车次",
  "没有查到符合条件的车次",
  "当前未找到从",
  "暂无符合条件的车次"
]);
var previous = /* @__PURE__ */ new WeakSet();
var updated = /* @__PURE__ */ new WeakMap();
function choose(plan) {
  const error = conflicts(plan);
  if (error) return { error };
  const { trains, seats, passengers } = plan;
  if (![trains, seats, passengers].every((items) => Array.isArray(items) && items.length && items.every((item) => typeof item === "string" && item.trim()))) return { error: "请核对乘车人、车次和席别。" };
  if (resultDateChanged(plan.date)) return { error: "车次列表日期与计划不一致。" };
  if (emptyMessage()) return { match: null, reason: reasons[1] };
  const body = byId("queryLeftTable");
  if (!body) return { error: "未能识别官网余票列表。" };
  if (!shown(body)) return { match: null, reason: reasons[0] };
  const header = headers(body);
  const candidates = [];
  let rejection = { step: 0 };
  for (const row of body.querySelectorAll(":scope > tr")) {
    if (previous.has(row) && !updated.has(row) || !shown(row)) continue;
    const number = [...row.querySelectorAll(".number")].filter(shown);
    if (number.length !== 1) continue;
    if (!rejection.step) rejection = { step: 1 };
    const train = text(number[0]).toUpperCase();
    if (!trains.includes(train)) continue;
    const [from, to] = stationNames(row);
    // The search form supplies the query, not the boarding station. Bind the
    // selected number to the actual pair on this fresh row for all later checks.
    candidates.push({ row, train, from, to });
  }
  let ambiguous = "";
  for (const train of trains) {
    const rows = candidates.filter((it) => it.train === train);
    if (!rows.length) continue;
    const { row, from, to } = rows[0];
    if (rows.length > 1 || !validStation(from) || !validStation(to) || from === to) {
      const step = rows.length > 1 ? 3 : 2;
      ambiguous ||= rejectionReason(plan,{step,train});
      continue;
    }
    for (const seat of seats) {
      const issue = seatStatus(row, header, train, seat, passengers.length);
      if (issue === null) {
        const buttons = [...row.querySelectorAll("a,button,[role=button]")].filter((el) => actionable(el, "预订"));
        if (buttons.length === 1) return { match: { train, seat, from, to }, button: buttons[0] };
        if (rejection.step < 11) rejection = { step: 11, train, seat };
        break;
      }
      if (issue > rejection.step) rejection = { step: issue, train, seat };
    }
  }
  if (ambiguous && rejection.step < 4) return {error:ambiguous + " 请重新查询，确保该车次只出现一个完整区间。"};
  return { match: null, reason: rejectionReason(plan, rejection) };
}
function findTicket(plan) {
  try {
    const { match, error, reason } = choose(plan);
    return error ? { error } : match ? { match } : { match: null, reason };
  } catch {
    return { error: unexpected };
  }
}
function clickBook(plan, expected) {
  try {
    const { match, error, button } = choose(plan);
    if (error) return failed(error);
    if (!match || match.train !== expected?.train || match.seat !== expected?.seat ||
        match.from !== expected.from || match.to !== expected.to) {
      return failed("车次或余票已变化，请重新核对。");
    }
    clickPageControl(button);
    return { ok: true };
  } catch {
    return failed(unexpected);
  }
}
function observeResults(callback) {
  let observer, timer;
  function disconnect() {
    observer?.disconnect();
    clearTimeout(timer);
  }
  try {
    const old = new WeakSet(document.querySelectorAll("#queryLeftTable > tr"));
    const updatedCells = /* @__PURE__ */ new WeakMap();
    previous = old;
    updated = updatedCells;
    const initialEmpty = emptyMessage();
    let wasEmpty = !!initialEmpty;
    let freshEmpty = false;
    observer = new MutationObserver((changes) => {
      const empty = emptyMessage();
      if (empty && (!wasEmpty || initialEmpty !== empty)) freshEmpty = true;
      wasEmpty = !!empty;
      for (const change of changes) {
        if (change.type === "attributes" && change.attributeName !== "aria-label") continue;
        const el = change.target.nodeType === Node.TEXT_NODE ? change.target.parentElement : change.target;
        const cell = el?.closest("#queryLeftTable > tr > td");
        if (cell && old.has(cell.parentElement) && seatInfo(cell).names.length && (change.type === "characterData" || change.attributeName === "aria-label" || [...change.addedNodes].some((node) => node.nodeType === Node.TEXT_NODE))) {
          if (!updatedCells.has(cell.parentElement)) updatedCells.set(cell.parentElement, /* @__PURE__ */ new WeakSet());
          updatedCells.get(cell.parentElement).add(cell);
        }
      }
      clearTimeout(timer);
      timer = setTimeout(() => {
        const refreshed = [...document.querySelectorAll("#queryLeftTable > tr")].some((row) => (!old.has(row) || updatedCells.has(row)) && shown(row) && shown(row.querySelector(".number")));
        if ((!freshEmpty || !emptyMessage()) && !refreshed) return;
        disconnect();
        callback();
      }, 150);
    });
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["style", "class", "hidden", "aria-hidden", "aria-label"]
    });
  } catch {
    disconnect();
  }
  return disconnect;
}

// extension/plan.js
var seatNames = ["二等座", "一等座", "商务座", "优选一等座", "二等卧", "一等卧", "高级软卧", "动卧", "软卧", "硬卧", "软座", "硬座", "无座"];
var beijingDay = (now = Date.now()) => new Date(now + 8 * 36e5).toISOString().slice(0, 10);
var list = (items, max, check2) => Array.isArray(items) && items.length >= 1 && items.length <= max && new Set(items).size === items.length && Array.from(items).every((v) => typeof v === "string" && check2(v));
function validatePlan(plan, now = Date.now()) {
  const { from, to, date, passengers, trains, seats } = plan || {};
  if (![from, to].every((s) => typeof s === "string" && /^[\p{Script=Han}A-Za-z0-9·（）()-]{1,30}$/u.test(s)) || from === to || from === "出发地" || to === "目的地") return "请在官网选择不同的出发站和到达站。";
  if (typeof date !== "string" || !/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date || date < beijingDay(now)) return "请在官网选择有效且未过期的乘车日期。";
  if (!list(passengers, 5, (s) => /^[\p{Script=Han}][\p{Script=Han}·]{0,28}[\p{Script=Han}]$/u.test(s)))
    return "请填写 1 至 5 位成人乘车人的中文全名，姓名不能重复。";
  if (!list(trains, 10, (s) => /^[A-Z]?[0-9]{1,5}$/.test(s)))
    return "请填写 1 至 10 个完整车次，车次不能重复。";
  if (!list(seats, seatNames.length, (s) => seatNames.includes(s))) return "请至少选择一种席别，不能重复。";
  return "";
}
var sameTrip = (a, b) => !!a && !!b && ["from", "to", "date"].every((k) => a[k] === b[k]);
var validMatch = (plan, match) => !!match && plan.trains.includes(match.train) && plan.seats.includes(match.seat);

// extension/checkout-dom.js
var visible2 = (el) => !!el && !el.closest('[hidden],[inert],[aria-hidden="true"]') && el.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) && [...el.getClientRects()].some((r) => r.width > 0 && r.height > 0);
var all = (root, selector) => [...root.querySelectorAll(selector)].filter(visible2);
var text2 = (el) => (el?.innerText ?? "").replace(/\s+/g, "");
var enabled = (el) => visible2(el) && !el.closest(':disabled,[disabled],[aria-disabled="true"],[aria-busy="true"],.disabled,[class*="-disabled"]') && getComputedStyle(el).pointerEvents !== "none";
var Halt = class extends Error {
};

// extension/berths.js
var fareGroup = new RegExp("(" + seatNames.filter((s) => s.endsWith("卧")).sort((a, b) => b.length - a.length).join("|") + ")[（(]([^（）()]+)[）)]", "g");
var quoted = /([上中下]铺)[:：]?[¥￥]?(\d{1,6})(?:\.(\d{1,2}))?元?/g;
var quoteError = "无法核对所选席别的各铺位价格，请手动选铺并确认。";
var pickerError = "无法核对选铺选项或人数，已暂停确认。";
function berthFares(seat, sources) {
  const fares = /* @__PURE__ */ new Map();
  if (!seat.endsWith("卧")) return fares;
  for (const source of sources) {
    for (const [, category, body] of source.replace(/\s+/g, "").matchAll(fareGroup)) {
      if (category !== seat || !/[上中下]铺/.test(body)) continue;
      if (body.replace(quoted, "").replace(/[,，、/]/g, "")) throw new Halt(quoteError);
      for (const [, label, yuan, decimal = ""] of body.matchAll(quoted)) {
        const price = Number(yuan) * 100 + Number(decimal.padEnd(2, "0"));
        if (!price || fares.has(label) && fares.get(label) !== price) throw new Halt(quoteError);
        fares.set(label, price);
      }
    }
  }
  return fares;
}
function isPlus(el) {
  const caption = text2(el) || (el.matches('input[type="button"]') ? el.value : "");
  if (caption && !/^[\ue000-\uf8ff]+$/.test(caption)) return /^[+＋]$/.test(caption);
  const label = el.getAttribute("aria-label") || el.title || "";
  if (label) return /^(?:[+＋]|(?:添加|增加|加)(?:一个|一张)?(?:上铺|中铺|下铺|数量)?)$/.test(label);
  return /(?:^|[-_\s])(?:plus|add|increase|jia)(?:$|[-_\s])/i.test(el.className);
}
function readGroup(root, label) {
  const groups = all(root, "li,div,span,p,dd,td,label").filter((el) => {
    const line = text2(el);
    return line.includes(label) && line.match(/[上中下]铺/g)?.length === 1 && !line.includes("已选铺") && !line.includes("确认") && !line.includes("返回修改");
  });
  const candidates = [];
  for (const el of groups) {
    const buttons = all(el, 'button,a,[role="button"],input[type="button"],i,span,div,em,b').filter(isPlus);
    const controls = [...new Set(buttons.map((b) => b.closest('button,a,[role="button"]') || b))];
    const plus = controls.filter((b) => !controls.some((other) => other !== b && other.contains(b)));
    if (plus.length !== 1 || !el.contains(plus[0]) || plus[0].closest("#qr_submit_id,#submitOrder_id") || plus[0].form && plus[0].type === "submit") continue;
    const amounts = text2(el).match(/\d+/g) || [];
    for (const input of all(el, 'input[type="number"],input[type="text"][readonly],input:not([type])[readonly]'))
      amounts.push(input.value);
    if (amounts.length !== 1 || !/^\d$/.test(amounts[0])) continue;
    candidates.push({ el, label, count: Number(amounts[0]), plus: plus[0] });
  }
  const hits = candidates.filter((a) => !candidates.some((b) => a !== b && a.el.contains(b.el)));
  if (hits.length !== 1) throw new Halt(pickerError);
  return hits[0];
}
function readPicker(dialog, people) {
  const body = text2(dialog);
  if (!body.includes("选铺")) return null;
  const totals = [...body.matchAll(/已选铺[:：]?(\d+)[/／](\d+)/g)];
  if (totals.length !== 1 || Number(totals[0][2]) !== people) throw new Halt(pickerError);
  const labels = ["上铺", "中铺", "下铺"].filter((label) => body.includes(label));
  if (!labels.length) throw new Halt(pickerError);
  const rows = labels.map((label) => readGroup(dialog, label));
  return { total: Number(totals[0][1]), rows };
}
function lowestAvailable(picker, fares) {
  const available = picker.rows.filter((r) => enabled(r.plus) && !r.plus.closest('.disable,.off,.is-disabled,[class*="disabled"]'));
  if (!available.length) throw new Halt("没有可选的铺位，请本人核对后再确认。");
  if (available.some((row) => !fares.has(row.label))) throw new Halt(quoteError);
  return available.sort((a, b) => fares.get(a.label) - fares.get(b.label))[0];
}
function countsMatch(picker, expected) {
  return !!picker && picker.rows.length === expected.size && picker.total === [...expected.values()].reduce((sum, n) => sum + n, 0) && picker.rows.every(({ label, count }) => expected.get(label) === count);
}

// extension/checkout.js
var dialogs = 'dialog,[role="dialog"],[role="alertdialog"],.dhtmlwindow,.modal,.dialog,.dhxwin_active,.up-box';
var fareList = ".left-ticket,#leftTicketInfo,#left_ticket,#leftTicket,.ticket-info .tickets";
var action = 'button,a,[role="button"]';
var summary = "#trainInfo,.train-info,#trainInfo_id,#confirmTrainInfo,#check_trainInfo,.ticket-no,#qr_trainInfo";
var inventory = new RegExp("(" + [...seatNames].sort((a, b) => b.length - a.length).join("|") + ")(?:[（(][^()（）]*[）)])?[:：]?(?:剩余|余|仅剩)?(\\d+张|无票|售罄|无(?!座)|候补|--)", "g");
var stopped = "任务已停止或超时，请在官网核对订单。";
var changed = "订单中的日期、车次或车站不符，请在官网核对。";
var namesError = "乘车人缺失、同名或选择不一致，请本人核对。";
var seatError = "指定席别不可用或余票不足，请在官网核对。";
var review = "无法完整核对普通成人票，请在官网手动检查。";
function check(test, message = review) {
  if (!test) throw new Halt(message);
}
var failure = (err) => ({ ok: false, error: err instanceof Halt ? err.message : review });
var success = () => ({ ok: true });
var active;
function guard(job, confirmation = null) {
  check(active === job && !job.signal?.aborted, stopped);
  check(Date.now() < job.deadline, job.waiting || stopped);
  check(window === window.top && location.origin === "https://kyfw.12306.cn" && /^\/otn\/confirmPassenger\/initDc\/?$/.test(location.pathname));
  check(!detectPage(), "官网有新提示，请返回页面检查。");
  const other = all(document, dialogs).some((el) => !confirmation || !el.contains(confirmation));
  check(
    !other && !all(document, '#randCode,#randCode_validate,[autocomplete="one-time-code"],[id*="captcha" i],iframe[title*="验证"]').length,
    "页面出现弹窗或验证，请本人处理。"
  );
  check(
    !all(document, 'input[type="checkbox"]:required:not(:checked)').length,
    "页面有需要本人确认的选项，请返回官网处理。"
  );
}
function fingerprint(p, m) {
  check(!validatePlan(p) && validMatch(p, m));
  return JSON.stringify([p.from, p.to, p.date, p.passengers, m.train, m.seat]);
}
var dateToken = /\d{4}[-年]\d{1,2}[-月]\d{1,2}/;
var tripLine = /^(?:列车信息[:：]?)?(\d{4})[-年](\d{1,2})[-月](\d{1,2})日?(?:\(?(?:周|星期)[一二三四五六日天]\)?)?([A-Z]?\d{1,5})次?([^()]+)\(\d{1,2}[:：]\d{2}(?:开|发|出发)?\)[—→–\->至]+([^()]+)\((?:(?:次日|当日|第\d+日))?\d{1,2}[:：]\d{2}(?:到|到达)?\)$/;
function tripFields(root) {
  const inScope = (el) => root !== document || !el.closest(dialogs);
  const candidates = new Set(all(root, summary).filter(inScope));
  const dates = document.evaluate(
    './/text()[string-length(.) < 160 and (contains(.,"-") or contains(.,"年"))]',
    root,
    null,
    XPathResult.ORDERED_NODE_SNAPSHOT_TYPE,
    null
  );
  for (let i = 0; i < dates.snapshotLength; i++) {
    const node = dates.snapshotItem(i);
    if (!dateToken.test(node.data)) continue;
    let el = node.parentElement;
    if (!inScope(el) || !visible2(el) || el.closest("script,style,nav,footer,select,input,textarea,template,td,aside")) continue;
    for (let depth = 0; depth < 5 && el && el !== root && el !== document.body; depth++, el = el.parentElement) {
      if (el.querySelector("table,form,select,input,button,textarea") || !visible2(el)) break;
      const line2 = text2(el);
      if (line2.length > 160) break;
      if (dateToken.test(line2) && /\d{1,2}[:：]\d{2}.*\d{1,2}[:：]\d{2}/.test(line2)) {
        candidates.add(el);
        break;
      }
    }
  }
  const items = [...candidates].filter((el) => dateToken.test(text2(el)));
  const lines = items.filter((el) => !items.some((inner) => inner !== el && el.contains(inner)));
  if (!lines.length) return null;
  check(lines.length === 1, "页面包含多条行程，无法唯一核对。");
  const line = lines[0].innerText.replaceAll("（", "(").replaceAll("）", ")");
  let found = line.replace(/\s+/g, "").match(tripLine);
  if (!found && line.match(/\d{4}[-年]\d{1,2}[-月]\d{1,2}/g)?.length === 1 && line.match(/\d{1,2}[:：]\d{2}/g)?.length === 2) {
    const itinerary = line.split("\n").find((part) => dateToken.test(part));
    found = itinerary?.replace(/\s+/g, "").match(tripLine);
  }
  check(found, "无法核对页面上的完整行程，请检查车次、日期和两站。");
  return found;
}
function verifyTrip(root, p, m) {
  const found = tripFields(root);
  if (!found) return false;
  const [, year, month, day, train, from, to] = found;
  check([year, month.padStart(2, "0"), day.padStart(2, "0")].join("-") === p.date && train === m.train && [p.from, p.from + "站"].includes(from) && [p.to, p.to + "站"].includes(to), changed);
  for (const line of all(root, fareList)) {
    for (const [, seat, qty] of text2(line).matchAll(inventory)) {
      if (seat === m.seat) check(Number.parseInt(qty, 10) >= p.passengers.length, seatError);
    }
  }
  return true;
}
function passengerBoxes(p) {
  let boxes = [...document.querySelectorAll('#normal_passenger_id input[type="checkbox"],input[id^="normalPassenger_"][type="checkbox"]')];
  if (!boxes.length) {
    const headings = all(document, 'h2,h3,[role="heading"]').filter((el) => text2(el) === "乘车人" && !el.closest(dialogs));
    check(headings.length <= 1, namesError);
    const list2 = headings[0]?.nextElementSibling;
    if (list2?.matches('ul,ol,[role="list"]') && visible2(list2))
      boxes = [...list2.querySelectorAll('li input[type="checkbox"]')];
  }
  if (!boxes.length) return null;
  const selected = /* @__PURE__ */ new Map();
  for (const box of boxes) {
    check(visible2(box) && !box.closest(dialogs), namesError);
    const labels = [...box.labels].filter(visible2);
    const li = box.closest("li");
    check(!li || li.querySelectorAll('input[type="checkbox"]').length === 1, namesError);
    const name = text2(labels.length === 1 ? labels[0] : li);
    const plain = name.replace(/[（(](?:成人|学生|儿童|残军)(?:票)?[）)]$/, "");
    check(name && !name.includes("*"), namesError);
    if (p.passengers.includes(plain)) {
      check(!selected.has(plain) && (plain === name || name.includes("成人")), namesError);
      selected.set(plain, box);
    } else check(!box.checked, namesError);
  }
  check(selected.size === p.passengers.length, namesError);
  return p.passengers.map((n) => selected.get(n));
}
var seatField = 'select[id^="seatType_"],select[name^="seatType_"]';
var ticketField = 'select[id^="ticketType_"],select[name^="ticketType_"]';
var nameField = 'input[id^="passenger_name_"],input[name^="passenger_name_"]';
function formFields() {
  const headers2 = all(document, "table tr").filter((tr) => {
    if (tr.closest(dialogs) || !tr.querySelector("th")) return false;
    const labels = [...tr.cells].map(text2);
    return ["票种", "席别", "姓名"].every((label) => labels.includes(label));
  });
  check(headers2.length <= 1);
  const fields = [];
  if (headers2.length) {
    const header = headers2[0];
    const labels = [...header.cells].map(text2);
    const column = (label) => {
      const i = labels.indexOf(label);
      check(i === labels.lastIndexOf(label) && visible2(header.cells[i]));
      return i;
    };
    const type = column("票种"), seat = column("席别"), name = column("姓名");
    const field = (tr, i, selector) => {
      const controls = all(tr.cells[i], selector);
      check(controls.length === 1);
      return controls[0];
    };
    for (const tr of header.closest("table").rows) {
      if (tr === header || !visible2(tr) || !all(tr, "input,select").length) continue;
      const last = Math.max(type, seat, name);
      check(tr.cells.length > last);
      for (const row of [header, tr]) {
        check([...row.cells].slice(0, last + 1).every((c) => c.colSpan === 1 && c.rowSpan === 1));
      }
      fields.push({
        seat: field(tr, seat, "select"),
        ticket: field(tr, type, "select"),
        input: field(tr, name, 'input:not([type]),input[type="text"]')
      });
    }
  } else {
    for (const seat of all(document, seatField)) {
      const tr = seat.closest("tr");
      check(tr && !tr.closest(dialogs));
      const names = all(tr, nameField);
      const tickets = all(tr, ticketField);
      check(names.length === 1 && tickets.length === 1);
      fields.push({ seat, ticket: tickets[0], input: names[0] });
    }
  }
  for (const [selector, key] of [[nameField, "input"], [ticketField, "ticket"], [seatField, "seat"]]) {
    check(all(document, selector).every((el) => fields.some((row) => row[key] === el)), namesError);
  }
  return fields;
}
function ticketRows(p, m) {
  const fields = formFields();
  check(fields.length <= p.passengers.length, namesError);
  if (fields.length < p.passengers.length) return null;
  const rows = /* @__PURE__ */ new Map();
  for (const { seat, ticket, input } of fields) {
    const name = input.value.trim();
    if (!name || !seat.options.length || !ticket.options.length) return null;
    check(!rows.has(name) && p.passengers.includes(name), namesError);
    check(
      ticket.selectedOptions.length === 1 && /^成人(?:票)?$/.test(ticket.selectedOptions[0].text.trim()),
      "检测到非普通成人票，请本人核对。"
    );
    const targets = [...seat.options].filter((opt) => {
      const caption = opt.text.replace(/\s+/g, "").replace(/[（(](?:(?:[上中下]铺)?[¥￥]?\d+(?:\.\d{1,2})?元?[,，、/]?){1,3}[）)]$/, "");
      return caption === m.seat && !opt.matches(':disabled,[hidden],[aria-disabled="true"]');
    });
    check(targets.length === 1 && !seat.multiple, seatError);
    rows.set(name, { seat, option: targets[0] });
  }
  return p.passengers.map((n) => rows.get(n));
}
function validateForm(job, p, m) {
  guard(job);
  check(verifyTrip(document, p, m), changed);
  check(passengerBoxes(p)?.every((box) => box.checked), namesError);
  const rows = ticketRows(p, m);
  check(rows?.every(({ option }) => option.selected), seatError);
  job.priceOptions = rows.map(({ option }) => option);
  job.fares = berthFares(m.seat, [...job.priceOptions.map((option) => option.text), ...all(document, fareList).map(text2)]);
  const buttons = all(document, "#submitOrder_id");
  check(buttons.length === 1 && buttons[0].matches(action) && enabled(buttons[0]) && text2(buttons[0]) === "提交订单", "提交订单按钮不可用，请检查官网提示。");
  return buttons[0];
}
function pause(signal) {
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(new Halt(stopped));
    };
    const timer = setTimeout(() => {
      signal?.removeEventListener("abort", abort);
      resolve();
    }, 120);
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) abort();
  });
}
async function prepareOrder(plan, match, signal, preview = false) {
  const job = { signal, deadline: Date.now() + 25e3, phase: "preparing" };
  active = job;
  try {
    signal?.addEventListener("abort", () => {
      job.key = "";
      if (active === job) active = null;
    }, { once: true });
    job.key = fingerprint(plan, match);
    const clicked = /* @__PURE__ */ new Set(), changedSeats = /* @__PURE__ */ new Set();
    for (; ; ) {
      guard(job);
      check(fingerprint(plan, match) === job.key);
      job.waiting = "预订页未识别到完整行程，尚未选择乘车人。";
      if (!verifyTrip(document, plan, match)) {
        await pause(signal);
        continue;
      }
      job.waiting = "预订页未找到可核对的乘车人列表，未提交订单。";
      const boxes = passengerBoxes(plan);
      if (!boxes) {
        await pause(signal);
        continue;
      }
      const index = boxes.findIndex((box) => !box.checked);
      if (index !== -1) {
        check(!clicked.has(index) && enabled(boxes[index]), namesError);
        clicked.add(index);
        guard(job);
        boxes[index].click();
        await pause(signal);
        continue;
      }
      job.waiting = "已勾选乘车人，但票面姓名或席别未加载完成，未提交订单。";
      const rows = ticketRows(plan, match);
      if (!rows) {
        await pause(signal);
        continue;
      }
      const next = rows.findIndex(({ option }) => !option.selected);
      if (next !== -1) {
        const { seat, option } = rows[next];
        check(!changedSeats.has(next) && enabled(seat), seatError);
        changedSeats.add(next);
        guard(job);
        seat.selectedIndex = option.index;
        seat.dispatchEvent(new Event("change", { bubbles: true }));
        await pause(signal);
        continue;
      }
      job.waiting = "已选好乘车人和席别，未找到可用的提交订单按钮。";
      if (!visible2(document.getElementById("submitOrder_id"))) {
        await pause(signal);
        continue;
      }
      job.waiting = "";
      validateForm(job, plan, match);
      if (preview) {
        active = null;
        job.key = "";
      } else job.phase = "ready";
      return success();
    }
  } catch (error) {
    if (active === job) active = null;
    return failure(error);
  }
}
function submitOrder(plan, match) {
  try {
    const job = active;
    check(job?.phase === "ready" && fingerprint(plan, match) === job.key, stopped);
    const button = validateForm(job, plan, match);
    job.phase = "submitted";
    job.deadline = Date.now() + 3e4;
    clickPageControl(button);
    return success();
  } catch (error) {
    active = null;
    return failure(error);
  }
}
var confirmLabel = /^(?:确认|确定|确认提交)$/;
var titleLabel = /^(?:请)?(?:核对(?:以下)?信息|确认订单信息|确认订单)(?:×|关闭)?$/;
var knownDialog = dialogs + ",#checkTicketInfo,#confirm_ticket,#check_ticketInfo";
var titleSelector = 'h1,h2,h3,h4,[role="heading"],.title,.up-box-hd,.hd,.tit,div,span,p';
function hasTitle(root) {
  return all(root, titleSelector).some((el) => !el.closest("table") && el.childElementCount < 5 && titleLabel.test(text2(el)));
}
function confirmationRoot(button) {
  const known = button.closest(knownDialog);
  for (let el = button.parentElement; el && el !== document.body; el = el.parentElement) {
    if (el.querySelector("#submitOrder_id,#normal_passenger_id")) break;
    if (!el.querySelector("table") || !hasTitle(el)) continue;
    const back = all(el, action).filter((item) => text2(item) === "返回修改");
    if (back.length > 1) return null;
    if (back.length === 1 || button.id === "qr_submit_id" && known && known.contains(el)) return el;
  }
  return null;
}
function confirmationPanels() {
  const pairs = [];
  for (const button of all(document, action)) {
    if (!confirmLabel.test(text2(button)) || button.closest("header,nav,footer,table")) continue;
    const dialog = confirmationRoot(button);
    if (dialog) pairs.push({ button, dialog });
  }
  return pairs;
}
function isBerthInteraction(target) {
  return confirmationPanels().some(({ dialog }) => dialog.contains(target) && text2(dialog).includes("选铺"));
}
// 12306 can freeze the header in its own table and fill the scrolling body later.
// Only pair it with the adjoining block in the same order dialog.
function splitPassengerSummary(dialog, tables) {
  const [header, body] = tables;
  if (!header) return;
  const rows = [...header.rows].filter(visible2);
  if (rows.length !== 1) return;
  // Keep physical column indices. The site has a blank spacer between 姓名 and
  // 证件类型 in BOTH tables. It can have zero width or contain a nonbreaking space.
  const cells = [...rows[0].cells];
  const label = (cell) => text2(cell).replace(/[\u200b\ufeff]/g, "");
  const labels = cells.map(label);
  const expected = ["序号", "席别", "票种", "姓名", "证件类型", "证件号码"];
  if (labels.filter(Boolean).join("|") !== expected.join("|")) return;
  const spacers = labels.flatMap((name, i) => name ? [] : [i]);
  const projected = ["姓名", "席别", "票种"].map((name) => labels.indexOf(name));
  const ordinal = labels.indexOf("序号");
  const plain = (cell) => cell.colSpan === 1 && cell.rowSpan === 1;
  const ambiguous = "核对弹窗中的乘车人列表不唯一，未点击确认。";
  const misaligned = "乘车人行与表头列数或内容不符，未点击确认。";
  check(cells.every(plain) && tables.length <= 2, ambiguous);
  check(cells.every((cell, i) => !labels[i] || visible2(cell)), misaligned);
  let block;
  for (let el = header; el !== dialog && !block; el = el.parentElement) {
    block = el.nextElementSibling;
    while (block && !visible2(block)) block = block.nextElementSibling;
  }
  const separateRows = all(dialog, "div,ul,ol,li,dl,p,section,[role=row]").filter((row) => {
    if (row.closest("table") || row.querySelector("table") || row.childElementCount < 3) return false;
    if (!(header.compareDocumentPosition(row) & Node.DOCUMENT_POSITION_FOLLOWING)) return false;
    const fields = [...row.children].filter(visible2);
    if (fields.length < 3) return false;
    return /^[1-9]\d*$/.test(text2(fields[0])) || /^(成人|学生|儿童)(票)?$/.test(text2(fields[2]));
  });
  let lines;
  if (body) {
    check(block?.contains(body) && !separateRows.length, ambiguous);
    const panel = header.closest(".table-list");
    if (panel) check(body.closest(".table-list") === panel, ambiguous);
    lines = [...body.rows].filter(visible2).map((row) => {
      const fields = [...row.cells];
      check(fields.every((cell) => cell.tagName === "TD" && plain(cell)), ambiguous);
      return fields;
    });
  } else {
    const first = separateRows[0];
    if (!first) return { headed: true, passengers: [] };
    check(block?.contains(first) && separateRows.every((row) => row.parentElement === first.parentElement), ambiguous);
    lines = separateRows.map((row) => [...row.children].filter(visible2));
  }
  const passengers = lines.map((fields, index) => {
    if (fields.length < expected.length) return [];
    check(fields.length === cells.length && spacers.every((i) => !label(fields[i])), misaligned);
    check(visible2(fields[ordinal]) && text2(fields[ordinal]) === String(index + 1), ambiguous);
    check(!fields.some((cell) => all(cell, "button,input,select,textarea,[contenteditable=true]").length), review);
    return projected.map((i) => visible2(fields[i]) ? text2(fields[i]) : "");
  });
  return { headed: true, passengers };
}
function passengerSummary(dialog) {
  const tables = all(dialog, "table").filter((t) => !t.querySelector("table") && t.querySelector("tr"));
  const split = splitPassengerSummary(dialog, tables);
  if (split) return split;
  const summaries = [];
  for (const table of tables) {
    const rows = [...table.rows].filter(visible2);
    const first = rows[0];
    if (!first) continue;
    const labels = [...first.cells].map(text2);
    const columns = ["姓名", "席别", "票种"];
    if (columns.every((k) => labels.includes(k))) {
      check(columns.every((k) => labels.indexOf(k) === labels.lastIndexOf(k)), review);
      check([...first.cells].every((cell) => cell.colSpan === 1 && cell.rowSpan === 1), review);
      const indices = columns.map((k) => labels.indexOf(k));
      const passengers = rows.slice(1).map((row) => indices.map((i) => {
        if (row.cells.length !== labels.length) return "";
        const cell = row.cells[i];
        return visible2(cell) && cell.colSpan === 1 && cell.rowSpan === 1 ? text2(cell) : "";
      }));
      summaries.push({ passengers, headed: true });
    } else if (rows.some((tr) => tr.querySelector("td"))) {
      check(!columns.some((k) => labels.includes(k)) && !first.querySelector("th"), review);
      summaries.push({ passengers: rows.map((tr) => all(tr, ":scope > td").map(text2)), headed: false });
    }
  }
  check(summaries.length <= 1, "核对弹窗中存在多张表格，无法确认唯一订单。");
  return summaries[0];
}
function hasConfirmation(plan) {
  const panels = confirmationPanels();
  if (panels.length !== 1) return false;
  const { button, dialog } = panels[0];
  if (!enabled(button) && !text2(dialog).includes("已选铺")) return false;
  if (!dateToken.test(text2(dialog)) || !/\d{1,2}[:：]\d{2}.*\d{1,2}[:：]\d{2}/.test(text2(dialog)) || !tripFields(dialog)) return false;
  const data = passengerSummary(dialog);
  if (!data || data.passengers.length < (plan?.passengers?.length || 1)) return false;
  return data.passengers.every((values) => values.length >= 3 && (!data.headed || values.every(Boolean)));
}
function validateConfirmation(dialog, button, p, m) {
  check(verifyTrip(dialog, p, m), changed);
  check(hasTitle(dialog));
  check(!/验证码|安全验证|身份核验|支付|付款|抢票|候补|同意协议|余票不足|无足够车票/.test(text2(dialog)));
  const data = passengerSummary(dialog);
  check(data && data.passengers.length === p.passengers.length, namesError);
  if (button.id !== "qr_submit_id" || !button.closest(knownDialog)) check(data.headed);
  const remaining = new Set(p.passengers);
  for (const values of data.passengers) {
    if (data.headed) {
      const [name, seat, ticket] = values;
      check(remaining.delete(name), namesError);
      check(seat === m.seat, "核对弹窗的席别与本次选择不符，未点击确认。");
      check(/^成人(?:票)?$/.test(ticket), "核对弹窗的票种不是成人票，未点击确认。");
    } else {
      const names = values.filter((n) => remaining.has(n));
      check(names.length === 1, namesError);
      const seats = values.filter((s) => seatNames.includes(s));
      check(seats.length === 1 && seats[0] === m.seat && values.some((s) => /^成人(?:票)?$/.test(s)), seatError);
      remaining.delete(names[0]);
    }
  }
  check(remaining.size === 0, namesError);
}
function checkedDialog(job, plan, match) {
  check(job?.phase === "submitted" && fingerprint(plan, match) === job.key, stopped);
  const panels = confirmationPanels();
  check(panels.length === 1, "无法唯一识别订单确认按钮，请核对官网。");
  const { button, dialog } = panels[0];
  check(!button.matches("[target],[download],[formaction],[formtarget]") && (!button.matches("a[href]") || /^(?:#|javascript:\s*(?:void\s*\(\s*0\s*\))?\s*;?)?$/i.test(button.getAttribute("href").trim())));
  check(
    !job.confirmPanel || job.confirmPanel === dialog && job.confirmButton === button,
    "确认弹窗已变化，请本人核对。"
  );
  job.confirmPanel = dialog;
  job.confirmButton = button;
  check(dialog && visible2(dialog));
  guard(job, dialog);
  validateConfirmation(dialog, button, plan, match);
  if (job.fares.size) {
    const quotes = berthFares(match.seat, [
      ...job.priceOptions.filter((opt) => opt.isConnected && opt.selected).map((opt) => opt.text),
      ...all(document, fareList).map(text2)
    ]);
    for (const [label, price] of quotes)
      check(job.fares.get(label) === price, "铺位报价发生变化，请本人核对后确认。");
  }
  return { dialog, button };
}
async function prepareBerths(plan, match) {
  const job = active;
  try {
    const people = plan.passengers.length;
    const { dialog } = checkedDialog(job, plan, match);
    check(!job.picking, stopped);
    job.picking = true;
    if (!match.seat.endsWith("卧") && !text2(dialog).includes("选铺")) return success();
    const read = () => {
      const live = checkedDialog(job, plan, match);
      check(live.dialog === dialog, changed);
      return readPicker(dialog, people);
    };
    if (match.seat.endsWith("卧") && !text2(dialog).includes("选铺")) await pause(job.signal);
    let picker = read();
    if (!picker) return success();
    check(match.seat.endsWith("卧"), seatError);
    const expected = new Map(picker.rows.map((row) => [row.label, 0]));
    check(countsMatch(picker, expected), "已有选铺记录或计数不符，请本人确认。");
    for (let i = 0; i < people; i++) {
      const { label, plus } = lowestAvailable(picker, job.fares);
      expected.set(label, expected.get(label) + 1);
      plus.click();
      const until = Date.now() + 1800;
      do {
        await pause(job.signal);
        picker = read();
        if (countsMatch(picker, expected)) break;
      } while (Date.now() < until);
      check(countsMatch(picker, expected), "选铺数量没有按预期更新，已停止确认，请本人核对。");
    }
    job.berths = expected;
    job.pickerDialog = dialog;
    return success();
  } catch (error) {
    if (active === job) active = null;
    return failure(error);
  }
}
function readyPosition(button) {
  if (!enabled(button)) return "";
  const rect = button.getBoundingClientRect();
  const x = rect.left + rect.width / 2, y = rect.top + rect.height / 2;
  if (!button.contains(document.elementFromPoint(x, y))) return "";
  return [x, y, rect.width, rect.height].map(Math.round).join("/");
}
// The summary can render before the page finishes enabling the confirm action.
// Wait BEFORE asking for the one-use permit, never retry an issued click.
async function waitForConfirmation(plan, match) {
  const job = active;
  try {
    let position = "", since = 0;
    job.waiting = "确认按钮尚未稳定或被遮挡，插件没有点击确认。";
    for (;;) {
      const { button } = checkedDialog(job, plan, match);
      const currentPosition = readyPosition(button);
      if (!currentPosition || currentPosition !== position) {
        position = currentPosition;
        since = performance.now();
      } else if (performance.now() - since >= 1000) {
        job.confirmPosition = position;
        job.waiting = "";
        return success();
      }
      await pause(job.signal);
    }
  } catch (error) {
    if (active === job) active = null;
    return failure(error);
  }
}
function confirmOrder(plan, match) {
  try {
    const job = active;
    check(job?.phase === "submitted" && fingerprint(plan, match) === job.key, stopped);
    const { button, dialog } = checkedDialog(job, plan, match);
    check(job.confirmPosition && readyPosition(button) === job.confirmPosition, "确认按钮已变化，未点击确认。");
    const picker = readPicker(dialog, plan.passengers.length);
    if (picker || job.berths) {
      check(job.berths && job.pickerDialog === dialog && countsMatch(picker, job.berths) && picker.total === plan.passengers.length, "确认前选铺信息发生变化，请本人核对。");
    }
    active = null;
    clickPageControl(button);
    return success();
  } catch (error) {
    active = null;
    return failure(error);
  }
}

// extension/content.js
var doc = crypto.randomUUID();
var isSearch = () => /^\/otn\/leftTicket\/init\/?$/.test(location.pathname);
var isCheckout = () => /^\/otn\/confirmPassenger\/initDc\/?$/.test(location.pathname);
var send = (msg) => chrome.runtime.sendMessage({ ...msg, doc });
var current;
var manualCheckout = false;
function takeOver(event) {
  if (!event.isTrusted || !(event.target instanceof Element)) return;
  if (event.type === "click" && isCheckout() && isBerthInteraction(event.target)) {
    manualCheckout = true;
    if (current?.auto && alive(current)) report(current, "attention", "检测到本人操作选铺弹窗，请在官网核对订单。");
    return;
  }
  const el = event.target.closest('a,button,input,select,[role="button"]');
  if (!el) return;
  if (event.type === "change" && !el.matches("select")) return;
  const caption = (el.innerText || "").replace(/\s/g, "");
  const checkout2 = isCheckout() && (el.matches('#submitOrder_id,#qr_submit_id,input[type="checkbox"]') || event.type === "change" || /^(提交订单|返回修改|确定|确认|确认提交)$/.test(caption));
  const search = isSearch() && (el.id === "query_ticket" || caption === "预订");
  if (!checkout2 && !search) return;
  if (checkout2) manualCheckout = true;
  if (current?.auto && alive(current)) report(current, "attention", "检测到本人操作，请在官网核对订单。");
}
window.addEventListener("click", takeOver, true);
window.addEventListener("change", takeOver, true);
function cancelActions(s) {
  s.abort.abort();
  s.cleanup?.();
  s.cleanup = null;
  clearTimeout(s.deadline);
  clearTimeout(s.prepareTimer);
  clearTimeout(s.nextTimer);
  clearTimeout(s.confirmTimer);
  s.review = null;
}
function close() {
  const s = current;
  current = null;
  if (!s) return;
  cancelActions(s);
  s.monitor.disconnect();
  clearTimeout(s.timer);
  clearTimeout(s.loginTimer);
}
function alive(s) {
  return current === s && !s.abort.signal.aborted;
}
function report(s, phase, detail = "") {
  if (s !== current || !phase || s.last === phase) return;
  const status = phase === "querying" ? "attention" : phase;
  s.last = phase;
  cancelActions(s);
  send({ op: "signal", id: s.id, phase: status, detail }).then((answer) => {
    if (s === current && !answer?.active) close();
  }).catch(() => {
    if (s === current) close();
  });
}
function condition() {
  return detectPage();
}
function blocked(s) {
  if (!alive(s)) return true;
  const status = condition();
  if (status) report(s, status);
  return !!status;
}
function fail(s, detail) {
  if (!blocked(s)) report(s, "attention", detail || "页面发生了变化，请手动核对。");
}
function deadline(s, ms, detail) {
  clearTimeout(s.deadline);
  s.deadline = setTimeout(() => fail(s, detail), ms);
}
async function permit(s, request, perform) {
  if (blocked(s)) return;
  const reply = await send({ ...request, id: s.id });
  if (blocked(s)) return;
  if (!reply?.approved || Date.now() > reply.until) {
    return fail(s, "操作许可已失效，已停止自动操作。");
  }
  const result = perform();
  if (!result?.ok) return fail(s, result?.error);
  return true;
}
async function review2(s) {
  if (s.preview || !alive(s) || !s.review) return;
  if (!hasConfirmation(s.review.plan)) {
    if (!s.confirmTimer) s.confirmTimer = setTimeout(() => {
      s.confirmTimer = null;
      if (alive(s) && s.review) inspectStatus(s);
    }, 150);
    return;
  }
  clearTimeout(s.confirmTimer);
  s.confirmTimer = null;
  const { plan, match } = s.review;
  s.review = null;
  deadline(s, 35e3, "提交结果尚未确认，请到官网核对订单，不要重复提交。");
  const prepared = await prepareBerths(plan, match);
  if (blocked(s)) return;
  if (!prepared.ok) return fail(s, prepared.error);
  const ready = await waitForConfirmation(plan, match);
  if (blocked(s)) return;
  if (!ready.ok) return fail(s, ready.error);
  const clicked = await permit(s, { op: "permit", step: "confirm" }, () => confirmOrder(plan, match));
  if (clicked && alive(s)) deadline(s, 35e3, "插件已点击一次“确认”，35 秒内未识别到排队或待付款结果。请先查看未完成订单，插件不会重复点击。");
}
function inspectStatus(s) {
  if (s !== current) return;
  const phase = condition();
  if (phase === "login") {
    s.loginSince ??= Date.now();
    if (Date.now() - s.loginSince < 1200) {
      clearTimeout(s.loginTimer);
      s.loginTimer = setTimeout(() => inspectStatus(s), 1250);
      return;
    }
  } else s.loginSince = null;
  if (phase === "querying" && !s.auto) return;
  if (phase) return report(s, phase);
  if (s.review) review2(s).catch((err) => fail(s, err instanceof Halt ? err.message : "无法识别订单核对弹窗，请检查官网订单状态。"));
}
function schedule() {
  const s = current;
  if (!s) return;
  if (s.review && alive(s)) {
    clearTimeout(s.timer);
    s.timer = null;
    if (!s.immediate) {
      s.immediate = true;
      queueMicrotask(() => {
        s.immediate = false;
        if (alive(s) && s.review) inspectStatus(s);
      });
    }
    return;
  }
  if (!s.timer) s.timer = setTimeout(() => {
    s.timer = null;
    inspectStatus(s);
  }, 180);
}
function watch(task) {
  if (current?.id === task.id) return current;
  close();
  const s = current = {
    id: task.id,
    auto: task.auto,
    preview: !!task.preview,
    abort: new AbortController(),
    attempt: 0,
    monitor: new MutationObserver(schedule)
  };
  s.monitor.observe(document.body, {
    subtree: true,
    childList: true,
    characterData: true,
    attributes: true,
    attributeFilter: ["hidden", "style", "class", "disabled", "aria-hidden", "aria-disabled"]
  });
  if (task.halted || !task.auto) cancelActions(s);
  schedule();
  return s;
}
function nextQuery(s, attempt, nextAt) {
  if (!alive(s) || s.preview || s.attempt !== attempt) return;
  clearTimeout(s.nextTimer);
  s.nextTimer = setTimeout(async () => {
    if (!alive(s) || s.attempt !== attempt || blocked(s)) return;
    try {
      const response = await send({ op: "due", id: s.id, attempt });
      if (response?.waiting) nextQuery(s, attempt, response.nextAt);
    } catch {
      fail(s, "无法连接任务，请检查查票页。");
    }
  }, Math.max(0, nextAt - Date.now()));
}
async function results(s, plan, attempt) {
  if (blocked(s) || s.attempt !== attempt) return;
  clearTimeout(s.deadline);
  s.cleanup?.();
  s.cleanup = null;
  const { match, error, reason } = findTicket(plan);
  if (error) return fail(s, error);
  const request = { op: "results", attempt, match };
  if (!match) {
    const response = await send({ ...request, id: s.id, reason });
    if (response?.finished && current === s) close();
    else if (response?.waiting) nextQuery(s, attempt, response.nextAt);
    else fail(s);
    return;
  }
  deadline(s, 3e4, "未进入可核对的预订页。请在官网检查订单。");
  await permit(s, request, () => clickBook(plan, match));
}
function query(msg) {
  const s = watch(msg.task);
  if (!alive(s) || !isSearch() || s.attempt >= msg.attempt) return { ok: false, error: "查询已停止或页面已变化。" };
  const phase = condition();
  if (phase) return { ok: false, phase, error: "请先处理官网提示。" };
  s.attempt = msg.attempt;
  clearTimeout(s.nextTimer);
  s.cleanup = observeResults(() => results(s, msg.plan, msg.attempt).catch(() => fail(s)));
  deadline(s, 35e3, "没有识别到新的余票结果，请检查网络、筛选和页面提示。");
  const response = clickQuery(msg.plan);
  if (!response.ok) cancelActions(s);
  return response;
}
async function checkout(s, plan, match) {
  if (blocked(s)) return;
  const prepared = await prepareOrder(plan, match, s.abort.signal, s.preview);
  if (blocked(s)) return;
  if (!prepared.ok) return fail(s, prepared.error);
  if (s.preview) {
    cancelActions(s);
    await send({ op: "previewDone", id: s.id });
    if (current === s) close();
    return;
  }
  deadline(s, 35e3, "未识别到完整的行程和乘车人信息，插件没有点击“确认”。请检查官网订单状态。");
  const clicked = await permit(s, { op: "permit", step: "submit" }, () => submitOrder(plan, match));
  if (!clicked || !alive(s)) return;
  s.review = { plan, match };
  schedule();
}
function snapshot() {
  const account = {};
  let status = detectPage(document, account);
  const trip = readTrip();
  const form = isSearch();
  if (form && !account.signedIn && !status) {
    status = "login";
    account.loginReason = "unknown";
  }
  let reason = "";
  if (status) reason = "请先处理官网提示。";
  else if (!trip) reason = "请在查票页选择实际出发站、到达站和乘车日期。";
  else if (document.querySelector("#wf:checked,#sf2:checked")) reason = "请先选择单程、普通票。";
  return { doc, form, ...trip, status, login: status === "login", ...account, reason };
}
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id || Date.now() > msg.until || msg.doc && msg.doc !== doc) return;
  if (msg.op === "inspect") return reply(snapshot());
  if (msg.op === "trainOptions" && isSearch()) {
    try { return reply(trainOptions()); }
    catch { return reply(failed("无法读取车次，请重新查询。")); }
  }
  if (msg.op === "stop") {
    if (current?.id === msg.id) close();
    return reply({ ok: true });
  }
  if (msg.op === "query") {
    if (!sameTrip(readTrip(), msg.plan)) return reply({ ok: false, error: "行程已改变，已停止查询。" });
    return reply(query(msg));
  }
  if (msg.op === "watch" || msg.op === "heartbeat") {
    const s = watch(msg.task);
    if (msg.task.halted) cancelActions(s);
    schedule();
    return reply({ ok: true, status: condition() });
  }
});
async function attach() {
  const result = await send({ op: "hello" });
  if (!result?.task || current) return;
  const s = watch(result.task);
  if (result.prepare) {
    if (manualCheckout) return fail(s, "页面已经有人操作，请本人核对并提交。");
    s.prepareTimer = setTimeout(() => checkout(s, result.plan, result.match).catch(() => fail(s)), 1400);
  }
}
window.addEventListener("pageshow", (e) => {
  if (e.persisted) attach().catch(close);
});
window.addEventListener("pagehide", close);
document.addEventListener("visibilitychange", schedule);
attach().catch(close);
