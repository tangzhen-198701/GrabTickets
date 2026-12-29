import {setupPicker} from "./train-picker.js";
// extension/common.js
var railURL = "https://kyfw.12306.cn/otn/leftTicket/init";
var providers = { pushplus: "PushPlus 微信", bark: "Bark · iPhone" };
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

// extension/plan.js
var seatNames = ["二等座", "一等座", "商务座", "优选一等座", "二等卧", "一等卧", "高级软卧", "动卧", "软卧", "硬卧", "软座", "硬座", "无座"];
var beijingDay = (now = Date.now()) => new Date(now + 8 * 36e5).toISOString().slice(0, 10);
var list = (items, max, check) => Array.isArray(items) && items.length >= 1 && items.length <= max && new Set(items).size === items.length && Array.from(items).every((v) => typeof v === "string" && check(v));
function validatePlan(plan2, now = Date.now()) {
  const { from, to, date, passengers, trains, seats: seats2 } = plan2 || {};
  if (![from, to].every((s) => typeof s === "string" && /^[\p{Script=Han}A-Za-z0-9·（）()-]{1,30}$/u.test(s)) || from === to || from === "出发地" || to === "目的地") return "请在官网选择不同的出发站和到达站。";
  if (typeof date !== "string" || !/^\d{4}-\d\d-\d\d$/.test(date) || !Number.isFinite(Date.parse(date)) || new Date(date).toISOString().slice(0, 10) !== date || date < beijingDay(now)) return "请在官网选择有效且未过期的乘车日期。";
  if (!list(passengers, 5, (s) => /^[\p{Script=Han}][\p{Script=Han}·]{0,28}[\p{Script=Han}]$/u.test(s)))
    return "请填写 1 至 5 位成人乘车人的中文全名，姓名不能重复。";
  if (!list(trains, 10, (s) => /^[A-Z]?[0-9]{1,5}$/.test(s)))
    return "请填写 1 至 10 个完整车次，车次不能重复。";
  if (!list(seats2, seatNames.length, (s) => seatNames.includes(s))) return "请至少选择一种席别，不能重复。";
  return "";
}

// extension/popup.js
var $ = (id) => document.getElementById(id);
$("version").textContent = "v" + chrome.runtime.getManifest().version;
var show = (id, value) => $(id).hidden = !value;
var send = (msg) => chrome.runtime.sendMessage(msg);
var [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
var tabId = tab?.id;
var snapshot;
var pending = false;
var latest = 0;
var draft = (await chrome.storage.session.get("draft")).draft;
var editing = "";
var seats = [];
let routes = [];
const routeText = items => items.map(r => r.train + " " + r.from + " → " + r.to).join("、");
var mode = "preview";
var consent = "";
var dismissedPreview = null;
var explain = {
  starting: "正在核对官网行程和登录状态。",
  waiting: "本轮未预订，将按原条件继续查询。",
  querying: "正在按车次和席别优先顺序查找余票，请勿手动刷新。",
  booking: "已匹配到余票，正在打开官网预订页。",
  preparing: "正在核对行程、乘车人和席别，请勿操作页面。",
  previewed: "试运行已结束。未提交订单，也未付款。",
  submitting: "正在提交订单或排队，请勿重复提交。",
  confirming: "正在等待官网返回排队或待付款结果，插件只点击一次“确认”。",
  watching: "已开启待支付、登录失效和验证提醒。请在本标签页手动查询和预订。",
  payment: "请立即在手机打开铁路 12306 App，进入“订单”核对未支付订单，在限时内本人付款。",
  login: "请在电脑官网重新登录，再检查订单和查询状态。",
  verify: "请回到官网完成本人核验，并核对订单。",
  attention: "请回到官网检查当前页面，并确认是否已有未支付订单。",
  error: "请查看官网提示，并确认是否已有未支付订单。",
  interrupted: "无法确认查询或订单状态，请在官网检查。",
  paid: "请在铁路 12306 订单中核对购票结果。",
  closed: "请在铁路 12306 检查是否已有订单。如需再次查票，请重新启动。",
  stopped: "已停止。请在官网核对订单状态。"
};
var loginNotes = {
  header: "官网右上角显示“请登录”。若已在其他标签页登录，点“同步登录状态”刷新本页一次。",
  unknown: "还没识别到官网账号入口。请等页面加载完毕，再同步登录状态。",
  dialog: "当前页面弹出了登录提示。请先在官网完成登录，提示消失后助手会重新检查。",
  expired: "官网提示登录已失效或需要重新登录。请在当前标签页重新登录并检查订单。",
  prompt: "当前页面有登录提示。请检查右上角是否显示姓名和“退出”。如果已登录，请刷新这个查票页。"
};
var split = (text) => text.split(/[,，、\s]+/).filter(Boolean);
function plan() {
  const { from, to, date } = snapshot.page;
  return {
    from,
    to,
    date,
    passengers: split($("passengers").value),
    trains: split($("trains").value.toUpperCase()),
    stationMode:"train",
    routes: routes.map(r => ({...r})),
    seats: [...seats]
  };
}
function revokeConsent() {
  consent = "";
  $("checked").checked = false;
}
function consentKey() {
  return JSON.stringify([mode, plan()]);
}
function updateSeats() {
  for (const button of $("seats").children) {
    const rank = seats.indexOf(button.dataset.seat) + 1;
    button.setAttribute("aria-pressed", String(!!rank));
    button.dataset.rank = rank ? String(rank) : "";
    button.setAttribute("aria-label", button.dataset.seat + (rank ? "，优先级 " + rank : ""));
  }
}
for (const seat of seatNames) {
  const button = document.createElement("button");
  button.dataset.seat = seat;
  button.textContent = seat;
  button.onclick = () => {
    seats = seats.includes(seat) ? seats.filter((x) => x !== seat) : [...seats, seat];
    updateSeats();
    edited();
  };
  $("seats").append(button);
}
function checkForm() {
  if (!editing) return;
  const input = plan();
  const invalid = validatePlan(input);
  const blocked = snapshot.page.reason;
  const complete = input.passengers.length && input.trains.length && input.seats.length;
  const action = mode === "preview" ? "查一次并试选乘车人和席别，不提交、不付款、不推送。" :
    "我同意自动提交并确认真实订单，由我付款。" +
    (input.seats.some(s => s.endsWith("卧")) ? "选铺优先低价，以实际分配为准。" : "");
  $("consent").textContent = "按所选车次的实际发到站预订，可能与查询站名不同。" + action;
  show("route-exceptions",routes.length > 0);
  $("route-exceptions").textContent = routes.length ? "列表显示 · " + routeText(routes) : "";
  if (routes.length) {
    $("consent").textContent = "按匹配时的实际车站预订（当前 " + routeText(routes) + "）。" + action;
  }
  $("checked").disabled = !!blocked || pending;
  if (blocked || consent !== consentKey()) revokeConsent();
  $("start").disabled = pending || !!blocked || !!invalid || !$("checked").checked || !consent;
  $("warning").textContent = blocked || (complete || $("checked").checked) && invalid || "";
  show("warning", $("warning").textContent);
}
function edited() {
  revokeConsent();
  $("feedback").textContent = "";
  draft = { key: editing, passengers: $("passengers").value, trains: $("trains").value, seats: [...seats], routes };
  chrome.storage.session.set({ draft });
  checkForm();
}
function resetEditor(key) {
  if (key === editing) return;
  editing = key;
  mode = "preview";
  revokeConsent();
  const saved = key && draft?.key === key ? draft : null;
  $("passengers").value = saved?.passengers || "";
  $("trains").value = saved?.trains || "";
  routes = saved?.routes || [];
  seats = saved?.seats?.filter((seat) => seatNames.includes(seat)) || [];
  updateSeats();
}
function render(state) {
  const { page: p, current: t, provider, sync } = state;
  const active = !!t?.active;
  const loading = !!sync?.loading;
  const canSync = !active && !loading && p?.form && p.login &&
    ["header","prompt","unknown"].includes(p.loginReason);
  const here = t?.tabId === tabId;
  const finishedPreview = t?.preview && !active && here && t.id !== dismissedPreview && !["payment", "paid"].includes(p?.status);
  const terminal = finishedPreview || t && !t.preview && !active && here && (p?.status === t.phase || !p?.form && !p?.status && t.phase === "stopped");
  const task = active || terminal;
  const canFollow = !task && !loading && p?.form && p.signedIn && !p.login && (!p.status || ["querying", "submitting"].includes(p.status));
  const editable = canFollow && !p.status && p.from && p.to && p.date;
  snapshot = state;
  syncPicker(editable ? p : null);
  resetEditor(editable ? JSON.stringify([tabId, p.from, p.to, p.date]) : "");
  const status = task ? t.phase : p?.status;
  const loginRecovered = task && here && t.halted && status === "login" && p?.signedIn && !p.status;
  const preview = task ? !!t.preview : !!editing && mode === "preview";
  $("title").textContent = loginRecovered ? active ? "任务已暂停" : "试运行已结束" : status ? phaseText[status] || "检查官网提示" : !p ? "打开官网查票" : p.login ? "请先登录" : editable ? "设置购票任务" : "请先选择行程";
  $("subtitle").textContent = task ? (preview ? "试运行（不提交）" : t.auto ? "正式购票" : "页面提醒") + " · " + new Date(t.created).toLocaleTimeString("zh-CN", { hour12: false }) + " 启动" : editable ? preview ? "单程成人票 · 只查一次 · 不提交订单" : "单程成人票 · 间隔最短 1 秒 · 最长 24 小时" : "铁路 12306 · 购票助手";
  if (editing) {
    $("mode-preview").setAttribute("aria-pressed", String(preview));
    $("mode-auto").setAttribute("aria-pressed", String(!preview));
    $("start").classList.toggle("live", !preview);
    $("start").textContent = preview ? "试运行（不提交）" : "启动自动购票";
  }
  const route = loading ? sync.previous : task && t.match?.from && t.matchDate ?
    {date:t.matchDate,from:t.match.from,to:t.match.to} : task ? t.plan || here && p : p;
  show("route", route?.from && route.to);
  if (route?.from && route.to) {
    $("trip").textContent = route.from + " → " + route.to;
    $("date").textContent = route.date;
  }
  $("note").textContent = loginRecovered ? "当前页已显示登录信息。原任务不会自动恢复，请先检查订单，避免重复提交。" : status === "login" && (!task || here) && loginNotes[p?.loginReason] ? loginNotes[p.loginReason] : finishedPreview ? status === "previewed" && t.match ? "已选好乘车人和席别，未提交订单或付款。" : explain.previewed : explain[status] || (!p ? "请登录电脑端 12306 查票页。安装或更新扩展后，请刷新已打开的官网标签页。" : p.login ? "请在 12306 官网登录，再打开扩展。" : p.reason || "请在官网选择出发站、到达站和出发日期。");
  if (loading) {
    $("title").textContent = "正在同步登录状态";
    $("note").textContent = "正在重新加载查票页。不会启动查询或提交订单。";
  } else if (canSync) {
    $("title").textContent = p.loginReason === "unknown" ? "等待官网账号信息" : "当前页未登录";
    $("subtitle").textContent = "铁路 12306 · 当前查票页";
    if (sync?.refreshed && p.loginReason === "header") {
      $("note").textContent = "刷新后官网仍显示“请登录”。点“去官网登录”，登录成功后回到这个查票页，再点“同步登录状态”。";
    }
  }
  const previous = !loading && sync?.refreshed && sync.previous;
  show("previous-trip", !!previous);
  $("previous-trip").textContent = previous ?
    "刷新前的行程为 " + previous.from + " → " + previous.to + "（" + previous.date + "）。请在官网重新选择该行程以恢复原草稿。" : "";
  show("note", !editing);
  const pausedAt = task && status === "attention" && t.pausedAt;
  if (pausedAt) {
    const [title, note] = {
      search: ["查票已暂停","插件还没有点击“预订”，本轮没有提交订单。"],
      booking: ["预订已暂停","插件还没有点击“提交订单”。请查看下方原因。"],
      confirmation: ["确认已暂停","已进入提交阶段，请先查看 12306 未支付订单，避免重复提交。"]
    }[pausedAt];
    $("title").textContent = title;
    $("note").textContent = note;
  }
  show("progress", task && (t.auto || t.preview));
  if (task && (t.auto || t.preview)) {
    $("count").textContent = "已查询 " + (t.attempts || 0) + " 次";
    $("clock").textContent = t.match ? t.match.train + " · " + t.match.seat : t.phase === "waiting" && t.nextAt ? "下次查询 " + new Date(t.nextAt).toLocaleTimeString("zh-CN", { hour12: false }) : "";
    $("summary").textContent = t.plan ? [
      t.plan.passengers.length + " 位成人",
      t.plan.trains.join("、"),
      t.plan.seats.join("、")
    ].join(" · ") : "";
    if (t.plan?.routes?.length && !t.match) $("summary").textContent += " · " + routeText(t.plan.routes);
  }
  const paused = active && ["login", "verify", "attention", "error", "interrupted"].includes(t.phase);
  const previousResult = task && t.detail && ["querying", "waiting"].includes(t.phase);
  $("warning").textContent = [
    task && t.detail && (previousResult ? "上次查询 · " : "") + t.detail,
    paused && t.auto && !preview && (pausedAt === "search" || pausedAt === "booking" ?
      "如需重试，请先停止任务。" : "自动操作已暂停，仅保留页面提醒。核对订单后，停止任务才可重新启动。")
  ].filter(Boolean).join(" ");
  show("warning", $("warning").textContent);
  $("provider").textContent = preview ? "试运行不发送手机通知" : provider ? providers[provider] : "未绑定，仅电脑提醒";
  $("bind").textContent = provider ? "管理" : "绑定手机";
  $("result").textContent = t?.delivery ? (pausedAt ? "暂停提醒 · " : "上次通知 · ") + t.delivery + (t.desktopFailed ? " 电脑通知失败。" : "") : "";
  show("result", !!t?.delivery && task && !preview);
  for (const id of ["editor", "agreement", "start", "terms"]) show(id, editing);
  show("follow", canFollow);
  $("follow").className = editing ? "secondary" : "primary";
  show("retry", !loading && !canSync && finishedPreview && p?.form);
  show("sync-login",canSync);
  show("go-login",canSync);
  $("sync-login").className = sync?.refreshed ? "secondary" : "primary";
  $("go-login").className = sync?.refreshed ? "primary" : "secondary";
  show("open", !loading && !active && !p?.form && status !== "payment");
  show("focus", active && !here);
  show("stop", active);
  $("stop").textContent = preview ? "停止试运行" : t?.auto ? "停止任务" : "停止提醒";
  checkForm();
}
async function refresh() {
  if (pending) return;
  const request = ++latest;
  try {
    const result = await send({ op: "state", tabId });
    if (request !== latest || pending) return;
    if (!result?.ok) throw new Error();
    render(result);
  } catch {
    revokeConsent();
    $("start").disabled = true;
    $("feedback").textContent = "无法获取页面状态，请重新打开扩展。";
  }
}
async function command(data) {
  if (pending) return;
  pending = true;
  for (const button of document.querySelectorAll("main button, main input")) button.disabled = true;
  $("feedback").textContent = "处理中…";
  try {
    const result = await send(data);
    if (!result?.ok) $("feedback").textContent = result?.error || "操作未完成，请核对官网。";
    else if (data.op === "stop") $("feedback").textContent = snapshot.current?.preview ? "试运行已停止，未提交订单。" : "任务已停止。已经提交的订单不会取消，请在官网核对。";
    else {
      $("feedback").textContent = "";
      if (data.mode === "auto" || data.mode === "preview") {
        draft = null;
        await chrome.storage.session.remove("draft");
      }
    }
  } catch {
    $("feedback").textContent = "请先检查官网状态，避免重复提交。";
  } finally {
    revokeConsent();
    for (const button of document.querySelectorAll("main button, main input")) button.disabled = false;
    $("start").disabled = true;
    pending = false;
    await refresh();
  }
}
$("settings").onclick = $("bind").onclick = () => chrome.runtime.openOptionsPage();
$("open").onclick = () => chrome.tabs.create({ url: railURL });
$("sync-login").onclick = () => command({op:"syncLogin",tabId,doc:snapshot.page?.doc});
$("go-login").onclick = () => command({op:"goLogin",tabId,doc:snapshot.page?.doc});
$("retry").onclick = () => {
  dismissedPreview = snapshot.current.id;
  $("feedback").textContent = "";
  render(snapshot);
};
$("focus").onclick = () => command({ op: "focus" });
$("passengers").oninput = edited;
$("trains").oninput = () => {
  const codes = split($("trains").value.toUpperCase());
  routes = routes.filter(r => codes.includes(r.train));
  edited();
};
const syncPicker = setupPicker({
  tabId,
  page: () => editing ? snapshot.page : null,
  readTrains:plan,
  apply(codes,stations) {
    $("trains").value = codes.join(", ");
    routes = stations;
    edited();
  }
});
for (const next of ["preview", "auto"]) {
  $("mode-" + next).onclick = () => {
    if (!editing || pending || mode === next) return;
    mode = next;
    revokeConsent();
    $("feedback").textContent = "";
    render(snapshot);
  };
}
$("checked").onchange = () => {
  consent = editing && $("checked").checked ? consentKey() : "";
  checkForm();
};
$("start").onclick = () => {
  checkForm();
  if (!editing || !$("checked").checked || $("start").disabled || consent !== consentKey()) return;
  command({ op: "start", tabId, mode, plan: plan(), agreed: true });
};
$("follow").onclick = () => command({ op: "start", tabId, mode: "watch" });
$("stop").onclick = () => command({ op: "stop", id: snapshot.current.id });
await refresh();
setInterval(refresh, 750);
