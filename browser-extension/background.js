// extension/plan.js
var seatNames = ["二等座", "一等座", "商务座", "优选一等座", "二等卧", "一等卧", "高级软卧", "动卧", "软卧", "硬卧", "软座", "硬座", "无座"];
var day = 864e5;
var queryInterval = 1e3;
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
function validRoutes(plan) {
  if (plan.routes === undefined) return true;
  const routes = plan.routes;
  return Array.isArray(routes) && routes.length <= plan.trains.length &&
    routes.every(item => item && plan.trains.includes(item.train) && item.from !== item.to &&
      [item.from,item.to].every(value => typeof value === "string" &&
        /^[\p{Script=Han}A-Za-z0-9·（）()-]{1,30}$/u.test(value))) &&
    new Set(routes.map(item => item.train)).size === routes.length;
}
function validTrainRow(plan,match) {
  return validMatch(plan,match) && match.from !== match.to &&
    [match.from,match.to].every(value => typeof value === "string" &&
      /^[\p{Script=Han}A-Za-z0-9·（）()-]{1,30}$/u.test(value) &&
      !["出发地","目的地","出发站","到达站"].includes(value));
}
function checkWindow(t, now = Date.now()) {
  if (now < t.created || now - t.created >= day) return "任务已到 24 小时上限或系统时间发生变化，请重新核对。";
  if (t.plan.date < beijingDay(now)) return "乘车日期已过，请核对行程。";
  return "";
}

// extension/push.js
var message = (title, body) => Object.freeze({ title, body });
var messages = Object.freeze({
  test: message("候车笺 · 测试通知", "收到这条消息，说明手机能接收候车笺的提醒。"),
  payment: message("候车笺 · 请核对待付款提示", "请在手机上打开铁路 12306 App，核对未支付订单。如确认需要购买，请本人在支付时限内付款。"),
  login: message("候车笺 · 需要登录", "请回到电脑上的铁路 12306 官网，亲自完成登录后检查页面状态。"),
  verify: message("候车笺 · 需要验证", "请回到电脑上的铁路 12306 官网，按页面提示亲自完成验证。"),
  attention: message("候车笺 · 需要人工核对", "自动操作已暂停。请回到电脑查看插件提示，并在铁路 12306 核对是否已有订单。"),
  queryPaused: message("候车笺 · 查票已暂停", "本轮尚未预订或提交。请打开电脑上的候车笺，查看查票页的具体提示。"),
  bookingPaused: message("候车笺 · 预订已暂停", "插件尚未提交订单。请在电脑上查看预订页和插件提示。"),
  interrupted: message("候车笺 · 监测中断", "请检查电脑的网络连接和铁路 12306 页面，确认是否需要重新开启监测。"),
  closed: message("候车笺 · 监测页面已关闭", "请在铁路 12306 核对当前状态。如需继续监测，请在电脑上重新打开页面并启用监测。"),
  stopped: message("候车笺 · 本次监测已结束", "请在铁路 12306 核对当前状态。停止监测不会取消购票或候补。"),
  error: message("候车笺 · 请检查页面", "请回到电脑上的铁路 12306 官网，查看页面提示并核对当前状态。")
});
function validToken(token) {
  return typeof token === "string" && /^[A-Za-z0-9]{32}$/.test(token);
}
var failure = (error) => ({ ok: false, error });
async function sendPush(token, kind, fetcher = fetch) {
  if (!validToken(token)) return failure("请填写 32 位字母或数字组成的 PushPlus 令牌。");
  if (typeof kind !== "string" || !Object.hasOwn(messages, kind)) return failure("不支持此类通知。");
  const { title, body } = messages[kind];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8e3);
  let response;
  try {
    response = await fetcher("https://www.pushplus.plus/send", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "omit",
      referrerPolicy: "no-referrer",
      redirect: "error",
      cache: "no-store",
      signal: controller.signal,
      body: JSON.stringify({ token, channel: "wechat", template: "txt", title, content: body })
    });
    if (!response.ok || response.redirected) {
      if (response.status >= 500) return failure("推送服务暂不可用，请稍后重试。");
      return failure("推送请求未获接受，请检查 PushPlus 设置。");
    }
    const result = await response.json();
    switch (result?.code) {
      case 200:
        return { ok: true };
      case 900:
        return failure("推送次数受限，请在 PushPlus 查看额度和账号状态。");
      case 903:
        return failure("PushPlus 令牌无效，请核对后重新设置。");
      case 905:
        return failure("PushPlus 要求发送方实名认证，请在其官网查看要求和费用。");
      default:
        return failure("推送请求未获接受，请检查 PushPlus 账号和收发设置。");
    }
  } catch {
    if (controller.signal.aborted) return failure("请求超时，请在微信中确认是否收到提醒。");
    if (response) return failure("无法确认推送结果，请在微信中查看。");
    return failure("网络异常，请检查连接和扩展的推送权限。");
  } finally {
    clearTimeout(timer);
  }
}

// extension/bark.js
function validBarkKey(key) {
  return typeof key === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(key);
}
var failure2 = (error) => ({ ok: false, error });
async function sendBark(key, kind, fetcher = fetch) {
  if (!validBarkKey(key)) return failure2("请只填写 Bark 设备 Key，长度为 16 至 64 位。");
  if (typeof kind !== "string" || !Object.hasOwn(messages, kind)) return failure2("不支持此类通知。");
  const { title, body } = messages[kind];
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8e3);
  let response;
  try {
    response = await fetcher("https://api.day.app/push", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
      referrerPolicy: "no-referrer",
      signal: controller.signal,
      body: JSON.stringify({ device_key: key, title, body })
    });
    if (!response.ok || response.redirected) {
      if (response.status >= 500) return failure2("推送服务暂不可用，请稍后重试。");
      if (response.status === 429) return failure2("Bark 请求次数受限，请稍后再试。");
      return failure2("推送请求未获接受，请在 Bark 中核对设备 Key。");
    }
    const result = await response.json();
    if (result?.code === 200) return { ok: true };
    return failure2("Bark 未接受推送请求，请检查设备 Key 和通知设置。");
  } catch {
    if (controller.signal.aborted) return failure2("请求超时，请在手机上确认是否收到提醒。");
    if (response) return failure2("无法确认推送结果，请在 Bark 中查看。");
    return failure2("网络异常，请检查连接和扩展的推送权限。");
  } finally {
    clearTimeout(timer);
  }
}

// extension/common.js
var hosts = {
  pushplus: "https://www.pushplus.plus/*",
  bark: "https://api.day.app/*"
};
var phaseText = {
  previewed: "试运行结束",
  starting: "正在启动",
  watching: "接收页面提醒",
  querying: "正在查询余票",
  waiting: "等待下次查询",
  booking: "正在预订",
  preparing: "正在核对乘车人",
  submitting: "正在提交或排队",
  confirming: "正在确认订单",
  login: "请重新登录",
  verify: "请完成验证",
  error: "请检查官网提示",
  interrupted: "查询已暂停",
  attention: "请人工核对",
  payment: "订单待支付",
  paid: "页面显示已支付",
  closed: "页面已关闭",
  stopped: "已停止提醒"
};
function isRail(url) {
  return typeof url === "string" && url.startsWith("https://kyfw.12306.cn/otn/");
}

// extension/background.js
var session = chrome.storage.session;
var local = chrome.storage.local;
var restricted = local.setAccessLevel({ accessLevel: "TRUSTED_CONTEXTS" });
var check = "hcj-check";
var retry = "hcj-retry";
var task = async () => (await session.get("task")).task;
var prefs = async () => (await local.get("phone")).phone;
var brief = (t) => ({ id: t.id, auto: t.auto, preview: !!t.preview, halted: !!t.halted, phase: t.phase });
var fail = (error) => ({ ok: false, error });
var officialMessage = async (tabId, message2) => {
  let timeout;
  try {
    return await Promise.race([
      chrome.tabs.sendMessage(tabId, { ...message2, until: Date.now() + 4500 }, { frameId: 0 }),
      new Promise((_, reject) => {
        timeout = setTimeout(() => reject(new Error("未收到页面回复")), 5e3);
      })
    ]);
  } finally {
    clearTimeout(timeout);
  }
};
var allowedSignals = /* @__PURE__ */ new Set(["submitting", "payment", "login", "verify", "error", "paid", "attention", "interrupted"]);
var paused = /* @__PURE__ */ new Set(["login", "verify", "error", "attention", "interrupted"]);
var checkoutPath = /^\/otn\/confirmPassenger\/initDc\/?$/;
var queryPath = /^\/otn\/leftTicket\/init\/?$/;
var queue = Promise.resolve();
function serial(fn) {
  const run = queue.then(() => restricted).then(fn);
  queue = run.catch(() => {
  });
  return run;
}
async function persist(t) {
  await session.set({ task: t });
  const text = { payment: "付款", login: "登录", verify: "验证", error: "!", attention: "核对", interrupted: "?", submitting: "排队", confirming: "确认", booking: "预订" }[t.phase] || (t.active ? "ON" : "");
  await chrome.action.setBadgeBackgroundColor({ color: ["ON", "排队"].includes(text) ? "#1161dc" : "#bb4a11" });
  await chrome.action.setBadgeText({ text });
  await chrome.action.setTitle({ title: "候车笺 · " + phaseText[t.phase] });
  if (!t.active) await chrome.alarms.clear(check);
}
async function authorized(provider) {
  return Object.hasOwn(hosts, provider) && chrome.permissions.contains({ origins: [hosts[provider]] });
}
async function mobile(phone, kind) {
  if (!phone || !await authorized(phone.provider)) return fail("请在设置中重新授权推送服务。");
  return phone.provider === "bark" ? sendBark(phone.key, kind) : sendPush(phone.key, kind);
}
async function desktop(kind, id) {
  const { title, body } = messages[kind];
  try {
    await chrome.notifications.create(id, {
      type: "basic",
      iconUrl: chrome.runtime.getURL("icon.png"),
      title,
      message: body,
      priority: 2,
      requireInteraction: kind !== "test"
    });
    return true;
  } catch {
    return false;
  }
}
function noticeFor(t,phase) {
  if (phase !== "attention") return phase;
  if (t.pausedAt === "search") return "queryPaused";
  if (t.pausedAt === "booking") return "bookingPaused";
  return phase;
}
async function deliver(t, kind, again = false) {
  const phone = await prefs();
  const result = phone ? await mobile(phone, noticeFor(t,kind)) : null;
  const transient = result && !result.ok && /^(网络异常|推送服务暂不可用)/.test(result.error);
  t.delivery = result?.ok ? "推送服务已受理" : result?.error || "未绑定手机，仅电脑提醒";
  t.retry = !again && transient ? kind : null;
  if (t.retry) {
    t.delivery += " 将重试一次。";
    await chrome.alarms.create(retry, { delayInMinutes: 1 });
  }
  await session.set({ task: t });
}
async function transition(t, phase, detail = "") {
  if (!t.active || t.phase === phase) return;
  if (["interrupted", "attention"].includes(phase) && paused.has(t.phase)) return;
  if (phase === "attention" && t.auto && !t.queued) {
    t.pausedAt = ["starting","querying","waiting"].includes(t.phase) ? "search" :
      ["booking","preparing"].includes(t.phase) ? "booking" : "confirmation";
  }
  t.phase = phase;
  t.updated = Date.now();
  t.detail = detail;
  if (phase !== "waiting") delete t.nextAt;
  if (["payment", "paid", "closed", "stopped", "previewed"].includes(phase) || t.preview && paused.has(phase)) t.active = false;
  if (paused.has(phase) || !t.active) {
    t.halted = true;
    delete t.plan;
  }
  if (t.retry !== phase) t.retry = null;
  const notify = !t.preview && Object.hasOwn(messages, phase) && phase !== "stopped" && (!t.alerts[phase] || Date.now() - t.alerts[phase] > 6e4);
  if (notify) {
    t.alerts[phase] = Date.now();
    t.delivery = "正在提醒…";
  }
  await persist(t);
  if (notify) {
    t.desktopFailed = !await desktop(noticeFor(t,phase), t.id + ":" + phase);
    await deliver(t, phase);
  }
}
async function halt(t, detail, phase = "attention") {
  await transition(t, phase, detail);
  return fail(detail);
}
async function query(t) {
  if (!t.active || !t.auto || t.halted || !["starting", "waiting"].includes(t.phase)) return;
  if (t.preview && t.attempts) return halt(t, "试运行仅查询一次。");
  if (t.nextAt && Date.now() < t.nextAt) return;
  const expired = checkWindow(t);
  if (expired) return halt(t, expired);
  t.attempts++;
  t.lastQuery = Date.now();
  await transition(t, "querying", t.phase === "waiting" ? t.detail : "");
  const response = await officialMessage(t.tabId, {
    op: "query",
    doc: t.doc,
    task: brief(t),
    plan: t.plan,
    attempt: t.attempts
  }).catch(() => null);
  if (!response?.ok) {
    return halt(
      t,
      response?.error || "无法连接查票页，请检查登录状态或页面是否已休眠。",
      ["login", "verify", "error"].includes(response?.phase) ? response.phase : "interrupted"
    );
  }
  t.lastQuery = Date.now();
  await session.set({ task: t });
  return { ok: true };
}
async function focus(tabId) {
  try {
    const tab = await chrome.tabs.update(tabId, { active: true });
    await chrome.windows.update(tab.windowId, { focused: true });
    return { ok: true };
  } catch {
    return fail("原标签页已关闭。");
  }
}
// Compare the itinerary across a single user-requested refresh. This record
// does not hold passenger data, account details, or permission to book.
const syncKey = id => "loginSync:" + id;
async function recentSync(tabId) {
  const key = syncKey(tabId);
  const saved = (await session.get(key))[key];
  if (!saved) return null;
  if (Date.now() - saved.at < 600000) return saved;
  await session.remove(key);
  return null;
}

async function loginAction(msg, current) {
  const { tabId, doc } = msg;
  if (current?.active) return fail("请先停止当前任务，再同步登录状态。");
  if (!Number.isInteger(tabId) || !doc) return fail("请重新打开当前查票页的插件。");
  const tab = await chrome.tabs.get(tabId);
  if (!tab.active || tab.status === "loading") return fail("请等查票页加载完成后再试。");
  const page = await officialMessage(tabId, { op: "inspect", doc });
  if (!page?.form || page.doc !== doc || page.status !== "login" ||
      !["header", "unknown", "prompt"].includes(page.loginReason)) {
    return fail("页面状态已变化，请检查当前查票页。");
  }
  if (msg.op === "goLogin") {
    await chrome.tabs.create({url:"https://kyfw.12306.cn/otn/resources/login.html",
      windowId:tab.windowId, openerTabId:tabId, active:true});
    return {ok:true};
  }
  const prior = await recentSync(tabId);
  if (prior?.doc === doc && Date.now() - prior.at < 10000) return fail("正在同步，请稍候。");
  const trip = prior?.trip || (page.from && page.to && page.date ?
    {from:page.from,to:page.to,date:page.date} : null);
  const key = syncKey(tabId);
  await session.set({[key]:{doc,trip,at:Date.now()}});
  try {
    await chrome.tabs.reload(tabId,{bypassCache:true});
    return {ok:true};
  } catch {
    await session.remove(key);
    return fail("查票页未能刷新，请检查网络和登录状态。");
  }
}

async function syncStatus(tabId,page) {
  const saved = await recentSync(tabId);
  if (!saved) return;
  if (!page || page.doc === saved.doc) {
    return {loading:Date.now() - saved.at < 10000,previous:saved.trip};
  }
  if (!page.form) return;
  const changed = saved.trip && !sameTrip(saved.trip,page);
  if (changed || page.login) return {refreshed:true,previous:changed ? saved.trip : null};
  if (page.signedIn) await session.remove(syncKey(tabId));
}

async function panel(msg) {
  const current = await task();
  if (msg.op === "syncLogin" || msg.op === "goLogin") return loginAction(msg,current);
  if (msg.op === "state") {
    const phone = await prefs();
    const provider = phone?.provider && await authorized(phone.provider) ? phone.provider : null;
    let page;
    if (Number.isInteger(msg.tabId)) {
      try {
        page = await officialMessage(msg.tabId, { op: "inspect" });
      } catch {
      }
    }
    const sync = !current?.active && Number.isInteger(msg.tabId) ? await syncStatus(msg.tabId,page) : null;
    return { ok: true, provider, stored: phone?.provider, page, current, sync };
  }
  if (msg.op === "save") {
    const { provider, key } = msg;
    if (!(provider === "pushplus" ? validToken(key) : provider === "bark" && validBarkKey(key))) return fail("请核对推送密钥格式。");
    if (!await authorized(provider)) return fail("尚未授予推送服务访问权限。");
    await local.set({ phone: { provider, key } });
    await chrome.alarms.clear(retry);
    return { ok: true };
  }
  if (msg.op === "forget") {
    await local.remove("phone");
    await chrome.alarms.clear(retry);
    return { ok: true };
  }
  if (msg.op === "test") {
    const shown = await desktop("test", "hcj-test");
    const phone = await prefs();
    if (phone) return mobile(phone, "test");
    return shown ? { ok: true, desktopOnly: true } : fail("未能显示通知，请检查系统通知权限。");
  }
  if (msg.op === "focus" && current) return focus(current.tabId);
  if (msg.op === "start") {
    if (current?.active) return fail("已有任务在运行，请勿重复启动。");
    const { tabId, plan } = msg;
    const tab = await chrome.tabs.get(tabId);
    if (!tab.active || !["auto", "watch", "preview"].includes(msg.mode)) return fail("请重新打开目标查票页。");
    const page = await officialMessage(tabId, { op: "inspect" });
    if (!page?.form || !page.signedIn || page.login || page.status && !(msg.mode === "watch" && ["querying", "submitting"].includes(page.status))) return fail("请登录并先处理页面提示，再从查票页启动。");
    const syncing = await recentSync(tabId);
    if (syncing?.doc === page.doc && Date.now() - syncing.at < 10000) return fail("请在刷新后的查票页核对行程。");
    const preview = msg.mode === "preview";
    const auto = msg.mode === "auto" || preview;
    if (auto) {
      if (msg.agreed !== true) return fail("请核对行程并确认本次操作。");
      const error = page.reason || validatePlan(plan);
      if (error) return fail(error);
      if (plan.stationMode !== "train" || !validRoutes(plan)) return fail("请重新打开新版插件，核对按车次预订的设置。");
      if (!sameTrip(page, plan)) return fail("官网行程已变化，请重新核对。");
    }
    const t = {
      id: crypto.randomUUID(),
      tabId,
      doc: page.doc,
      auto,
      preview,
      active: true,
      phase: "starting",
      created: Date.now(),
      updated: Date.now(),
      attempts: 0,
      alerts: {}
    };
    if (auto) {
      t.plan = plan;
      await session.remove("draft");
    }
    await session.remove(syncKey(tabId));
    await chrome.alarms.clear(retry);
    await persist(t);
    await chrome.alarms.create(check, { periodInMinutes: 1 });
    if (auto) return query(t);
    const response = await officialMessage(tabId, { op: "watch", doc: t.doc, task: brief(t) }).catch(() => null);
    if (!response?.ok) {
      await transition(t, "stopped");
      return fail("页面已变化，请重新打开扩展。");
    }
    await transition(t, "watching");
    return { ok: true };
  }
  if (msg.op === "stop" && current?.active && msg.id === current.id) {
    await transition(current, "stopped");
    await officialMessage(current.tabId, { op: "stop", id: current.id }).catch(() => null);
    return { ok: true };
  }
  return fail("任务状态有更新，请重新打开扩展。");
}
async function attach(t, doc, path) {
  if (!doc) return;
  if (doc !== t.doc) {
    t.doc = doc;
    if (t.auto && !t.halted) {
      if (t.phase === "booking" && checkoutPath.test(path) && Date.now() - t.updated < 6e4 && !checkWindow(t)) {
        if (t.plan.stationMode !== "pinned" || !validTrainRow(t.plan,t.match) ||
            t.plan.from !== t.match.from || t.plan.to !== t.match.to)
          return halt(t,"预订行程与刚才匹配的车次或车站不符。");
        await transition(t, "preparing");
        return { task: brief(t), prepare: true, plan:t.plan, match: t.match };
      }
      const login = /^\/otn\/(?:login\/|resources\/login\.html|view\/login)/.test(path);
      if (login) await transition(t, "login");
      else if (!["submitting", "confirming"].includes(t.phase)) {
        await transition(t, "attention", "页面意外跳转或被刷新，已停止自动操作，请检查订单。");
      }
    }
    await session.set({ task: t });
  }
  return { task: brief(t) };
}
async function handle(msg, sender) {
  if (sender.id !== chrome.runtime.id || !msg) return;
  if (["popup.html", "options.html"].some((path2) => sender.url === chrome.runtime.getURL(path2))) return panel(msg);
  if (!isRail(sender.url) || sender.frameId !== 0 || !sender.tab) return;
  const t = await task();
  if (!t?.active || sender.tab.id !== t.tabId) return { active: false };
  const path = new URL(sender.url).pathname;
  if (msg.op === "hello") return attach(t, msg.doc, path);
  if (msg.id !== t.id || msg.doc !== t.doc) return { active: false };
  if (msg.op === "signal" && allowedSignals.has(msg.phase)) {
    if (msg.phase === "submitting") {
      t.queued = true;
      await session.set({ task: t });
    }
    if (msg.phase === "submitting" && t.auto && !["submitting", "confirming"].includes(t.phase)) {
      if (!t.halted) await transition(t, "attention", "页面已出现订单队列，请核对是否有其他订单。");
    } else {
      await transition(t, msg.phase, msg.detail || "");
    }
    return { active: t.active, halted: t.halted };
  }
  if (!t.auto || t.halted || !t.plan) return { approved: false };
  const expired = checkWindow(t);
  if (expired) return halt(t, expired);
  if (msg.op === "due" && !t.preview && queryPath.test(path) && t.phase === "waiting" && msg.attempt === t.attempts) {
    if (Date.now() < t.nextAt) return { waiting: true, nextAt: t.nextAt };
    return query(t);
  }
  if (msg.op === "previewDone" && t.preview && checkoutPath.test(path) && t.phase === "preparing") {
    await transition(t, "previewed");
    return { finished: true };
  }
  if (msg.op === "results" && queryPath.test(path) && t.phase === "querying" && msg.attempt === t.attempts) {
    if (Date.now() - t.updated > 45e3) return halt(t, "查询结果超时，请在官网重新核对。");
    if (msg.match === null) {
      if (t.preview) {
        await transition(t, "previewed", msg.reason || "未匹配到足够的可预订余票，未点击预订。");
        return { finished: true };
      }
      t.nextAt = t.lastQuery + queryInterval;
      const reason = typeof msg.reason === "string" && msg.reason.length <= 180 ? msg.reason : "";
      await transition(t, "waiting", reason);
      return { waiting: true, nextAt: t.nextAt };
    }
    if (t.plan.stationMode !== "train" || !validTrainRow(t.plan, msg.match))
      return halt(t, "无法核对本轮车次、席别或实际车站。请重新查询。");
    const {train,seat,from,to} = msg.match;
    t.match = {train,seat,from,to};
    t.matchDate = t.plan.date;
    // No other train, station pair or seat can be substituted after booking.
    t.plan = {...t.plan,from,to,trains:[train],seats:[seat],routes:[],stationMode:"pinned"};
    await transition(t, "booking");
  } else if (msg.op === "permit" && !t.preview && checkoutPath.test(path) && !t.queued && (msg.step === "submit" && t.phase === "preparing" || msg.step === "confirm" && t.phase === "submitting")) {
    if (Date.now() - t.updated > 45e3) return halt(t, "订单核对超时，请到官网检查。");
    await transition(t, msg.step === "submit" ? "submitting" : "confirming");
  } else return { approved: false };
  return { approved: true, until: Date.now() + 3e3 };
}
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  serial(() => handle(msg, sender)).then(reply, () => reply(fail("无法连接页面，请确认已打开 12306 查票页并刷新。")));
  return true;
});
chrome.alarms.onAlarm.addListener((alarm) => serial(async () => {
  const t = await task();
  if (!t) return chrome.alarms.clear(alarm.name);
  if (alarm.name === retry && t.retry && t.retry === t.phase && Date.now() - t.updated < 18e4) {
    if (t.retry === "payment") {
      const page = await officialMessage(t.tabId, { op: "inspect" }).catch(() => null);
      if (page?.status !== "payment") {
        t.retry = null;
        t.delivery = "未能重新确认待支付状态，请到 12306 查验订单。";
        if (page?.status === "paid") t.phase = "paid";
        await persist(t);
        return;
      }
    }
    await deliver(t, t.retry, true);
  }
  if (alarm.name !== check || !t.active) return;
  if (t.auto && !t.halted) {
    const expired = checkWindow(t);
    if (expired) return halt(t, expired);
    if (t.phase === "waiting" && Date.now() >= t.nextAt) return query(t);
  }
  const response = await officialMessage(t.tabId, { op: "heartbeat", task: brief(t), doc: t.doc }).catch(() => null);
  if (!response?.ok && !t.halted) return transition(t, "interrupted");
  if (t.auto && !t.halted && t.phase !== "waiting" && Date.now() - t.updated > 5e4) {
    if (response.status === "submitting" && ["submitting", "confirming"].includes(t.phase)) {
      t.queued = true;
      t.updated = Date.now();
      return persist(t);
    }
    if (["payment", "paid", "login", "verify", "error"].includes(response.status)) return transition(t, response.status);
    return halt(t, "未能及时确认页面结果。请核对未支付订单，切勿重复提交。", "interrupted");
  }
}));
chrome.tabs.onRemoved.addListener((tabId) => serial(async () => {
  await session.remove(syncKey(tabId));
  const t = await task();
  if (t?.active && t.tabId === tabId) await transition(t, "closed");
}));
chrome.notifications.onClicked.addListener((id) => serial(async () => {
  const t = await task();
  if (t && id.startsWith(t.id + ":")) await focus(t.tabId);
}));
