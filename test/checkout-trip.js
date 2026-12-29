// node test/checkout-trip.js — synthetic V486 checkout and delayed review rows, no real account or network.
async function main() {
  const {default:assert} = await import('node:assert/strict');
  const {mkdir} = await import('node:fs/promises');
  const {resolve} = await import('node:path');
  const {chromium} = await import('playwright-core');
  const extension = resolve('browser-extension');
  const url = 'https://kyfw.12306.cn/otn/leftTicket/init';
  const date = new Date(Date.now() + 7 * 86400000 + 8 * 3600000).toISOString().slice(0,10);
  const checkout = 'https://kyfw.12306.cn/otn/confirmPassenger/initDc';
  const errors = [];
  const cases = ['seven','sevenLate','sevenBusy','sevenChanged','sevenName','sevenText','sevenDuplicate','sevenMissing',
    'success','preview','wrongForm','wrongDialog','table','spans','list','row',
    'wrongName','wrongSeat','extraPassenger','duplicateTable','wrappedTable'];
  const requested = process.argv.slice(2);
  for (const kind of requested) assert.ok(cases.includes(kind),'Unknown case: '+kind);
  const widths = [38,47,45,55,32,90,130];
  function sevenColumnReview() {
    const heading = ['序号','席别','票种','姓名','','证件类型','证件号码'].map((label,i) =>
      '<th rowspan="1" colspan="1" style="width:'+widths[i]+'px">'+label+'</th>').join('');
    return '<div id="checkticketinfo_id" hidden><div class="up-box w664" id="content_checkticketinfo_id">' +
      '<div class="up-box-hd">请核对以下信息</div><div class="up-box-bd ticket-check">' +
      '<div class="info2" id="check_ticket_tit_id"><strong class="mr5">'+date+'（周四）</strong>' +
      '<strong class="ml5">V486</strong>次<strong title="深圳" class="ml5">深圳</strong>站' +
      '<strong title="广州北">（09:50开）—广州北</strong>站（11:38到） </div>' +
      '<div class="table-list"><div class="table-list-head"><table class="table-a">' +
      '<thead><tr>'+heading+'</tr></thead></table></div>' +
      '<div class="table-list-body" style="max-height:164px"><table class="table-a">' +
      '<tbody id="check_ticketInfo_id"></tbody></table></div></div>' +
      '<p>积分累计规则说明</p><p>*系统将随机为您申请席位，暂不支持自选席位。</p>' +
      '<div class="lay-btn" id="confirmDiv"><a id="back_edit_id" href="javascript:" class="btn92">返回修改</a> ' +
      '<a href="javascript:" class="btn92s" id="qr_submit_id">确认</a></div></div></div></div>';
  }
  let variant;
  const html = '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,">' +
    '<header id="J-header-login">您好，<a id="login_user">模拟旅客甲</a> | <a>退出</a></header>' +
    '<input id="fromStationText" value="深圳东"><input id="toStationText" value="广州北">' +
    '<input id="train_date" value="' + date + '"><button id="query_ticket">查询</button>' +
    '<div id="sear-result1">深圳东 → 广州北（' + date.slice(5,7) + '月' + date.slice(8) + '日）</div>' +
    '<table><thead><tr><th>车次</th><th>出发站 到达站</th><th>发时 到时</th><th>硬座</th><th>备注</th></tr></thead>' +
    '<tbody id="queryLeftTable"></tbody></table>';
  await mkdir('test-results',{recursive:true});
  const ctx = await chromium.launchPersistentContext('',{
    channel:'chromium', headless:true,
    args:['--disable-extensions-except='+extension,'--load-extension='+extension,
      '--host-resolver-rules=MAP * ~NOTFOUND','--disable-background-networking','--disable-notifications']
  });
  ctx.setDefaultTimeout(8000);
  try {
    await ctx.route('**/*',route => {
      const req = route.request();
      if (req.url().startsWith('chrome-extension:')) return route.continue();
      if (req.method() === 'GET' && req.url() === url)
        return route.fulfill({contentType:'text/html; charset=utf-8',body:html});
      if (req.method() === 'GET' && req.url() === checkout) {
        const inline = ['success','preview','wrongForm','wrongDialog'].includes(variant);
        const seven = variant.startsWith('seven');
        const detailed = variant === 'wrappedTable' || seven;
        const trip = origin => detailed ?
          '<span>'+date+'（周四）</span> <span>V486次</span> <span>'+origin+'站（09:50开）—广州北站（11:38到）</span>' :
          date + ' V486次 ' + origin + '站（09:10开）—广州北站（11:30到）';
        const cell = detailed ? 'th' : 'td';
        const heading = ['序号','席别','票种','姓名','证件类型','证件号码']
          .map(label => '<'+cell+'>'+label+'</'+cell+'>').join('');
        const review = inline ?
          '<table id="travellers"><tr><td>序号</td><td>席别</td><td>票种</td><td>姓名</td></tr></table>' +
          '<p>系统将随机为您申请席位，暂不支持自选席位。</p><button id="back">返回修改</button><button id="confirm">确认</button>' :
          '<table><tr>'+heading+'</tr></table><div id="travellers"></div><p>*积分累计规则说明。</p>' +
          '<p>*系统将随机为您申请席位，暂不支持自选席位。</p>' +
          '<div><a href="javascript:" id="back">返回修改</a> <a href="javascript:" id="confirm">确认</a></div>';
        const checkoutHTML = '<!doctype html><meta charset="utf-8"><link rel="icon" href="data:,">' +
          '<header><a id="login_user">模拟旅客甲</a> | <a>退出</a></header>' +
          '<div id="trainInfo">'+trip(variant === 'wrongForm' ? '深圳东' : '深圳')+'</div>' +
          '<ul id="normal_passenger_id"><li><input id="normalPassenger_0" type="checkbox"><label for="normalPassenger_0">模拟旅客乙</label></li>' +
          '<li><input id="normalPassenger_1" type="checkbox"><label for="normalPassenger_1">模拟旅客甲</label></li></ul>' +
          '<table><tr><th>票种</th><th>席别</th><th>姓名</th></tr>' +
          '<tr><td><select id="ticketType_1"><option>成人票</option></select></td>' +
          '<td><select id="seatType_1"><option>硬卧</option><option>硬座（¥23.5元）</option></select></td>' +
          '<td><input id="passenger_name_1"></td></tr></table><button id="submitOrder_id">提交订单</button>' +
          (seven ? sevenColumnReview() :
            '<section id="review" hidden><h2>请核对以下信息</h2><div>'+trip(variant === 'wrongDialog' ? '深圳北' : '深圳')+'</div>'+review+'</section>') +
          '<div id="queue" hidden>订单已经提交，系统正在处理中，请稍等。</div>' +
          '<div id="payment" hidden>订单待支付，请在规定时间内完成支付。<button id="pay">去支付</button></div>' +
          '<script>(' + simulateCheckout.toString() + ')(' + JSON.stringify(variant) + ',' + JSON.stringify(widths) + ');</script>';
        return route.fulfill({contentType:'text/html; charset=utf-8',body:checkoutHTML});
      }
      errors.push(req.method() + ' ' + req.url());
      return route.abort();
    });
    ctx.on('page',p => p.on('pageerror',err => errors.push(err.message)));
    const worker = ctx.serviceWorkers()[0] || await ctx.waitForEvent('serviceworker');
    const popupURL = new URL('popup.html',worker.url()).href;
    for (let i=0;i<60;i++) {
      if (await worker.evaluate(() => !!globalThis.chrome?.notifications?.create)) break;
      await new Promise(resolve => setTimeout(resolve,50));
    }
    await worker.evaluate(async () => {
      self.desktop = [];
      self.mobile = [];
      chrome.notifications.create = async (id,data) => {self.desktop.push(data.title);};
      chrome.permissions.contains = async () => true;
      self.fetch = async (url,init) => {
        if (url !== 'https://www.pushplus.plus/send') throw Error('unexpected push URL');
        self.mobile.push(JSON.parse(init.body).title);
        return Response.json({code:200});
      };
      await chrome.storage.local.set({phone:{provider:'pushplus',key:'x'.repeat(32)}});
    });
    function simulateCheckout(kind,widths) {
      let readyAt;
      const seven = kind.startsWith('seven');
      const layout = {wrongName:'spans',wrongSeat:'list',extraPassenger:'row',wrappedTable:'table',duplicateTable:'table'}[kind] || kind;
      function renderPeople(people) {
        if (seven) {
          const body = document.getElementById('check_ticketInfo_id');
          const values = [...people[0]];
          const spacer = kind === 'sevenName' ? '模拟旅客乙' : kind === 'sevenText' ? '未识别内容' : '';
          if (kind !== 'sevenMissing') values.splice(4,0,spacer);
          const row = body.insertRow();
          values.forEach((value,i) => {
            const cell = row.insertCell();
            cell.style.width = widths[i]+'px';
            cell.textContent = value;
          });
          if (kind === 'sevenDuplicate') {
            const first = body.closest('table');
            const duplicate = first.cloneNode(true);
            duplicate.tBodies[0].removeAttribute('id');
            first.after(duplicate);
          }
          return;
        }
        const box = document.getElementById('travellers');
        const inline = box.tagName === 'TABLE';
        const table = inline ? box : layout === 'table' ? document.createElement('table') : null;
        if (table && !inline) box.append(table);
        for (const person of people) {
          const row = table ? table.insertRow() : document.createElement(layout === 'list' ? 'ul' : 'div');
          if (layout === 'row') row.className = 'row';
          if (!table) box.append(row);
          for (const value of inline ? person.slice(0,4) : person) {
            const cell = table ? row.insertCell() :
              document.createElement(layout === 'list' ? 'li' : layout === 'row' ? 'div' : 'span');
            cell.textContent = value;
            if (!table) row.append(cell);
          }
        }
      }
      const by = id => document.getElementById(id);
      const review = by(seven ? 'checkticketinfo_id' : 'review');
      const confirmButton = by(seven ? 'qr_submit_id' : 'confirm');
      const hit = name => sessionStorage.setItem(name,String(Number(sessionStorage.getItem(name))+1));
      // Record even clicks that would be lost before the page binds its handler.
      confirmButton.addEventListener('click',event => {
        event.preventDefault();
        if (!sessionStorage.ready || !confirmButton.onclick ||
            (kind === 'sevenBusy' && !sessionStorage.resumed)) hit('early');
      }, true);
      by('normalPassenger_0').onchange = () => hit('wrongPassenger');
      by('normalPassenger_1').onchange = () => {
        hit('passenger');
        setTimeout(() => {by('passenger_name_1').value='模拟旅客甲';},190);
      };
      by('seatType_1').onchange = () => hit('seat');
      by('submitOrder_id').onclick = () => {
        hit('submit');
        review.hidden = false;
        setTimeout(() => {
          const name = kind === 'wrongName' ? '模拟旅客乙' : by('passenger_name_1').value;
          const seat = kind === 'wrongSeat' || by('seatType_1').selectedIndex !== 1 ? '硬卧' : '硬座';
          const people = [['1',seat,'成人票',name,'居民身份证','TEST***']];
          if (kind === 'extraPassenger') people.push(['2',seat,'成人票','模拟旅客乙','居民身份证','TEST***']);
          renderPeople(people);
          if (kind === 'duplicateTable') renderPeople(people);
          readyAt = performance.now();
          hit('ready');
          if (kind === 'sevenLate') {
            setTimeout(() => {
              confirmButton.onclick = confirmOrder;
              hit('bound');
            },450);
          } else if (kind === 'sevenBusy') {
            setTimeout(() => {
              confirmButton.setAttribute('aria-busy','true');
              hit('busy');
            },200);
            setTimeout(() => {
              confirmButton.setAttribute('aria-busy','false');
              hit('resumed');
            },1100);
          } else if (kind === 'sevenChanged') {
            setTimeout(() => {
              by('check_ticketInfo_id').rows[0].cells[3].textContent = '模拟旅客乙';
              hit('changed');
            },300);
          }
        },250);
      };
      by(seven ? 'back_edit_id' : 'back').onclick = () => hit('back');
      by('pay').onclick = () => hit('pay');
      if (kind !== 'sevenLate') confirmButton.onclick = confirmOrder;
      function confirmOrder(event) {
        event.preventDefault();
        window.confirmDelay = performance.now() - readyAt;
        hit('confirm');
        review.hidden=true;
        by('queue').hidden=false;
        setTimeout(() => {
          by('queue').hidden=true;
          by('payment').hidden=false;
        },600);
      }
    }
    async function run(kind) {
      variant = kind;
      const preview = kind === 'preview';
      const success = ['seven','sevenLate','sevenBusy','success','table','spans','list','row','wrappedTable'].includes(kind);
      const rejected = !preview && !success;
      const rail = await ctx.newPage();
      await rail.goto(url);
      await rail.evaluate(({checkout,kind}) => {
        const body = document.getElementById('queryLeftTable');
        const times = kind === 'wrappedTable' || kind.startsWith('seven') ? ['09:50','11:38'] : ['09:10','11:30'];
        const render = () => {
          body.innerHTML = '<tr><td><a class="number">V486</a></td><td class="cdz"><strong>深圳</strong><br><strong>广州北</strong></td>' +
            '<td class="cds"><strong class="start-t">'+times[0]+'</strong><br><strong>'+times[1]+'</strong></td>' +
            '<td id="YZ_V486" aria-label="V486次列车，硬座票价23.5元，余票有">有</td><td><button>预订</button></td></tr>';
        };
        const hit = name => sessionStorage.setItem(name,String(Number(sessionStorage.getItem(name))+1));
        render();
        document.querySelector('#query_ticket').onclick = () => {hit('query');render();};
        body.onclick = e => {if (e.target.matches('button')) {hit('book');location.assign(checkout);}};
      },{checkout,kind});
      const pane = await ctx.newPage();
      await rail.bringToFront();
      await pane.goto(popupURL);
      await pane.fill('#passengers','模拟旅客甲');
      await pane.click('#seats button[data-seat="硬座"]');
      if (preview) {
        await pane.click('#choose-trains');
        const choice = pane.locator('#train-options button[data-train="V486"]');
        assert.match(await choice.innerText(),/深圳(?!东).*广州北/s);
        if (await choice.getAttribute('aria-pressed') !== 'true') await choice.click();
        await pane.click('#apply-trains');
      } else {
        // Match the reported path, typing only the exact train code.
        await pane.fill('#trains','v486');
        await pane.click('#mode-auto');
      }
      await pane.check('#checked');
      await pane.click('#start');
      await rail.waitForURL(checkout);
      const phase = preview ? 'previewed' : success ? 'payment' : 'attention';
      const state = () => worker.evaluate(async () => (await chrome.storage.session.get('task')).task);
      const deadline = Date.now()+10000;
      let current;
      do {
        await new Promise(resolve => setTimeout(resolve,125));
        current = await state();
        if (current?.phase === phase || current?.halted) break;
      } while(Date.now()<deadline);
      assert.equal(current?.phase,phase,kind+' '+JSON.stringify(current));
      assert.equal(current.match.train,'V486');
      assert.equal(current.match.from,'深圳');
      assert.equal(current.match.to,'广州北');
      await new Promise(resolve => setTimeout(resolve,500));
      const counts = await rail.evaluate(() => Object.fromEntries(Object.entries(sessionStorage)));
      const expected = {query:'1',book:'1'};
      const submitted = kind !== 'wrongForm' && !preview;
      if (kind !== 'wrongForm') Object.assign(expected,{passenger:'1',seat:'1'});
      if (submitted) Object.assign(expected,{submit:'1',ready:'1'});
      if (kind === 'sevenLate') expected.bound = '1';
      if (kind === 'sevenBusy') Object.assign(expected,{busy:'1',resumed:'1'});
      if (kind === 'sevenChanged') expected.changed = '1';
      if (success) expected.confirm='1';
      assert.deepEqual(counts,expected,kind);
      const delay = await rail.evaluate(() => window.confirmDelay);
      if (success) {
        assert.ok(Number.isFinite(delay) && delay >= 0);
        assert.ok(await rail.isVisible('#payment'));
      } else {
        assert.equal(delay,undefined);
        assert.equal(await rail.isVisible(kind.startsWith('seven') ? '#checkticketinfo_id' : '#review'),submitted);
      }
      if (kind !== 'wrongForm') {
        assert.equal(await rail.inputValue('#passenger_name_1'),'模拟旅客甲');
        assert.match(await rail.inputValue('#seatType_1'),/^硬座/);
      }
      const notices = await worker.evaluate(() => [self.desktop.splice(0),self.mobile.splice(0)]);
      for (const titles of notices) {
        assert.equal(titles.length,preview ? 0 : 1);
        if (success) assert.match(titles[0],/待付款|待支付/);
        if (rejected) assert.doesNotMatch(titles[0],/待付款|待支付/);
      }
      if (rejected) {
        assert.ok(current.halted);
        if (kind === 'wrongForm' || kind === 'wrongDialog') assert.match(current.detail,/车站|站点|行程/);
        if (kind === 'wrongName' || kind === 'extraPassenger') assert.match(current.detail,/乘车人/);
        if (kind === 'wrongSeat') assert.match(current.detail,/席别/);
        if (kind === 'duplicateTable' || kind === 'sevenDuplicate') assert.match(current.detail,/列表不唯一/);
        if (['sevenName','sevenText','sevenMissing'].includes(kind)) assert.match(current.detail,/与表头列数或内容不符/);
        await pane.click('#stop');
      }
      console.log('Synthetic V486',kind,'confirmations',Number(counts.confirm || 0),'payments',Number(counts.pay || 0),
        success ? 'row-to-confirm '+delay.toFixed(1)+' ms' : 'stopped before confirmation');
      await pane.close();
      await rail.close();
    }
    for (const kind of requested.length ? requested : cases) await run(kind);
    assert.deepEqual(errors,[]);
  } finally {await ctx.close();}
}
main().catch(error => {console.error(error);process.exitCode=1;});
