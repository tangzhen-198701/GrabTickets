// extension/common.js
var hosts = {
  pushplus: "https://www.pushplus.plus/*",
  bark: "https://api.day.app/*"
};
var providers = { pushplus: "PushPlus 微信", bark: "Bark · iPhone" };

// extension/push.js
var message = (title, body) => Object.freeze({ title, body });
var messages = Object.freeze({
  test: message("候车笺 · 测试通知", "收到这条消息，说明手机能接收候车笺的提醒。"),
  payment: message("候车笺 · 请核对待付款提示", "请在手机上打开铁路 12306 App，核对未支付订单。如确认需要购买，请本人在支付时限内付款。"),
  login: message("候车笺 · 需要登录", "请回到电脑上的铁路 12306 官网，亲自完成登录后检查页面状态。"),
  verify: message("候车笺 · 需要验证", "请回到电脑上的铁路 12306 官网，按页面提示亲自完成验证。"),
  attention: message("候车笺 · 需要人工核对", "自动操作已暂停。请回到电脑查看插件提示，并在铁路 12306 核对是否已有订单。"),
  interrupted: message("候车笺 · 监测中断", "请检查电脑的网络连接和铁路 12306 页面，确认是否需要重新开启监测。"),
  closed: message("候车笺 · 监测页面已关闭", "请在铁路 12306 核对当前状态。如需继续监测，请在电脑上重新打开页面并启用监测。"),
  stopped: message("候车笺 · 本次监测已结束", "请在铁路 12306 核对当前状态。停止监测不会取消购票或候补。"),
  error: message("候车笺 · 请检查页面", "请回到电脑上的铁路 12306 官网，查看页面提示并核对当前状态。")
});
function validToken(token) {
  return typeof token === "string" && /^[A-Za-z0-9]{32}$/.test(token);
}

// extension/bark.js
function validBarkKey(key) {
  return typeof key === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(key);
}

// extension/options.js
var $ = (id) => document.getElementById(id);
var send = (msg) => chrome.runtime.sendMessage(msg);
var provider = "pushplus";
var bound = null;
function info(message2) {
  $("feedback").textContent = message2;
}
function choose(name) {
  provider = name;
  $("key").value = "";
  info("");
  for (const type of Object.keys(hosts)) {
    $(type).setAttribute("aria-pressed", String(name === type));
    $("guide-" + type).hidden = name !== type;
  }
  $("label").textContent = name === "bark" ? "Bark 设备 Key" : "PushPlus 消息令牌";
  $("key").placeholder = bound === name ? "已保存，填写新密钥可替换" : name === "bark" ? "输入设备 Key" : "输入 32 位令牌";
}
function reflect(name) {
  bound = name;
  $("bound").textContent = bound ? "已绑定 " + providers[bound] : "仅电脑提醒";
  $("test").textContent = bound ? "测试已绑定渠道" : "测试电脑通知";
  $("forget").hidden = !bound;
}
async function execute(fn) {
  for (const button of document.querySelectorAll("button")) button.disabled = true;
  info("处理中…");
  try {
    await fn();
  } catch {
    info("操作未完成，请检查扩展权限。");
  } finally {
    for (const button of document.querySelectorAll("button")) button.disabled = false;
  }
}
async function revokeOthers(keep) {
  for (const [name, host] of Object.entries(hosts)) {
    if (name !== keep) await chrome.permissions.remove({ origins: [host] });
  }
}
$("save").onclick = () => execute(async () => {
  const key = $("key").value.trim();
  if (!(provider === "bark" ? validBarkKey(key) : validToken(key))) return info("密钥格式有误，请只填写对应服务的令牌或 Key。");
  const allowed = await chrome.permissions.request({ origins: [hosts[provider]] });
  if (!allowed) return info("未授予推送权限，绑定未更改。");
  const result = await send({ op: "save", provider, key });
  if (!result.ok) return info(result.error);
  await revokeOthers(provider);
  reflect(provider);
  choose(provider);
  info("绑定已保存。请发送测试通知，在手机上确认收到了消息。");
});
$("test").onclick = () => execute(async () => {
  if ($("key").value || bound && provider !== bound) return info("请先保存当前密钥，或切回已绑定的渠道。");
  const result = await send({ op: "test" });
  info(!result.ok ? result.error : result.desktopOnly ? "已请求电脑通知，请检查系统通知设置。" : "推送服务已受理，请在手机上确认是否收到。");
});
$("forget").onclick = () => execute(async () => {
  await send({ op: "forget" });
  await revokeOthers(null);
  reflect(null);
  choose(provider);
  info("已解除手机绑定。");
});
for (const type of Object.keys(hosts)) $(type).onclick = () => choose(type);
var state = await send({ op: "state" });
reflect(state.stored);
choose(bound || "pushplus");
if (state.stored && !state.provider) {
  $("bound").textContent = "推送权限已撤回";
  info("请重新绑定，或解除绑定并清除本地密钥。");
}
