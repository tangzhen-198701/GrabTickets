const el = id => document.getElementById(id);
const pair = r => r.from + " → " + r.to;
const same = (a,b) => a.from === b.from && a.to === b.to;
const limit = 10;
function part(tag,label,className) {
  const node = document.createElement(tag);
  node.textContent = label;
  if (className) node.className = className;
  return node;
}

export function setupPicker({tabId,page,readTrains,apply}) {
  const dialog = el("picker");
  const list = el("train-options");
  const filter = el("train-filter");
  let selected = [], rows = [], trip, generation = 0;
  let buttons = [];
  const report = msg => {el("pick-status").textContent = msg;};
  function update() {
    const chips = el("picked");
    chips.replaceChildren();
    el("pick-count").textContent = selected.length + " / " + limit;
    const alternatives = selected.filter(r => !same(r,trip));
    report(alternatives.length ?
      "请注意实际车站：" + alternatives.map(r => r.train + " " + pair(r)).join("、") :
      "按每趟车列出的实际车站预订，最多选 10 趟。");
    for (const [index, entry] of selected.entries()) {
      const chip = part("button",(index+1) + " · " + entry.train + " ×");
      chip.setAttribute("aria-label","移除 " + entry.train + " " + pair(entry));
      chip.onclick = () => {selected.splice(index,1); update();};
      chips.append(chip);
    }
    for (const {row,button,rank} of buttons) {
      const index = selected.findIndex(r => row.train === r.train && same(row,r));
      button.setAttribute("aria-pressed",String(index >= 0));
      rank.textContent = index >= 0 ? String(index+1) : "";
    }
    el("apply-trains").disabled = selected.length > limit;
  }
  function toggle(row) {
    const index = selected.findIndex(r => r.train === row.train);
    if (index >= 0) {
      // A train number has one priority slot, even if its displayed pair changed.
      if (same(selected[index],row)) selected.splice(index,1);
      else selected[index] = row;
    } else {
      if (selected.length >= limit) return report("已选满 10 趟，请先移除一趟。");
      selected.push(row);
    }
    update();
  }
  function draw() {
    const query = filter.value.trim().toUpperCase();
    const fragment = document.createDocumentFragment();
    buttons = [];
    for (const row of rows) {
      if (query && ![row.train,row.from,row.to].some(value => value.toUpperCase().includes(query))) continue;
      const button = part("button","");
      const rank = part("span","","pick-rank");
      button.dataset.train = row.train;
      button.append(rank,part("strong",row.train),part("span",pair(row)),part("small",row.time));
      if (!same(row,trip)) {
        const label = row.from === trip.from ? "到站不同" : row.to === trip.to ? "出发站不同" : "两站不同";
        button.append(part("span",label,"station-flag"));
      }
      button.onclick = () => toggle(row);
      buttons.push({row,button,rank});
      fragment.append(button);
    }
    if (!buttons.length) fragment.append(part("p",rows.length ? "没有匹配的车次，请更换搜索词。" : "请先在官网查询，再打开车次列表。"));
    list.replaceChildren(fragment);
    list.scrollTop = 0;
    update();
  }
  async function open() {
    const p = page();
    if (!p?.doc || !p.signedIn || p.status || !p.form) return;
    const token = ++generation;
    trip = {from:p.from,to:p.to,date:p.date,doc:p.doc};
    const {trains,routes} = readTrains();
    selected = [...new Set(trains.filter(t => /^[A-Z]?\d{1,5}$/.test(t)))].map(train =>
      routes.find(r => r.train === train) || {train,from:trip.from,to:trip.to});
    el("pick-route").textContent = pair(trip);
    el("pick-date").textContent = trip.date;
    rows = [];
    buttons = [];
    filter.value = "";
    list.replaceChildren(part("p","正在读取官网已显示的车次…"));
    update();
    dialog.showModal();
    try {
      const result = await chrome.tabs.sendMessage(tabId,
        {op:"trainOptions",doc:p.doc,until:Date.now()+4500},{frameId:0});
      if (generation !== token || !dialog.open) return;
      if (!result?.ok || !same(result.trip,trip) || result.trip.date !== trip.date) {
        list.replaceChildren(part("p",result?.error || "行程已变化，请重新打开车次列表。"));
        return;
      }
      rows = result.options;
      selected = selected.map(entry => {
        const matching = rows.filter(row => row.train === entry.train);
        return matching.length === 1 ? matching[0] : entry;
      });
      draw();
    } catch {
      if (token === generation) list.replaceChildren(part("p","无法连接查票页，请刷新官网后重试。"));
    }
  }
  const current = p => p && p.doc === trip.doc && same(p,trip) && p.date === trip.date;
  el("choose-trains").onclick = open;
  el("cancel-trains").onclick = () => dialog.close();
  el("clear-trains").onclick = () => {selected = [];update();};
  el("apply-trains").onclick = () => {
    if (!current(page()) || selected.length > limit) return dialog.close();
    const routes = selected.filter(r => !same(r,trip)).map(({train,from,to}) => ({train,from,to}));
    apply(selected.map(r => r.train),routes);
    dialog.close();
  };
  filter.oninput = draw;
  return p => {if (dialog.open && !current(p)) dialog.close();};
}
