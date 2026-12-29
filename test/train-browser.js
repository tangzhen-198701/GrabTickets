// node test/train-browser.js — isolated Chromium, synthetic passenger and
// results. A "booking" records an event in memory, with no navigation.
async function main() {
  const {default:assert} = await import('node:assert/strict');
  const {mkdir} = await import('node:fs/promises');
  const {resolve} = await import('node:path');
  const {chromium} = await import('playwright-core');
  const extension = resolve('browser-extension');
  const url = 'https://kyfw.12306.cn/otn/leftTicket/init';
  const date = new Date(Date.now() + 7 * 86400000 + 8 * 3600000).toISOString().slice(0,10);
  const errors = [];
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
    await worker.evaluate(() => {
      self.unexpected = [];
      self.fetch = async () => {self.unexpected.push('fetch'); throw Error('offline fixture');};
      self.mockAlerts = [];
      chrome.notifications.create = async (id,data) => {self.mockAlerts.push(data);};
    });
    const task = () => worker.evaluate(async () => (await chrome.storage.session.get('task')).task);
    const priority = ['V486','V342','Z586'];
    async function scenario({name,typed,availability={},changedOrigin,expected,shot=false,simulateAuto=false,duplicate=false}) {
      const rail = await ctx.newPage();
      await rail.goto(url);
      await rail.evaluate(({availability,changedOrigin,duplicate}) => {
        const body = document.getElementById('queryLeftTable');
        const events = window.events = [];
        // Reverse the requested priority. A query replaces the rows, so the
        // extension must re-read the new availability and station pair.
        const render = fresh => {
          body.innerHTML = ['Z586','V342','V486'].map((train,i) => {
            const from = train === 'V486' ? (fresh && changedOrigin || '深圳') : '深圳东';
            const qty = fresh ? availability[train] || '有' : '有';
            return '<tr><td><a class="number">' + train + '</a></td>' +
              '<td class="cdz"><strong>' + from + '</strong><br><strong>广州北</strong></td>' +
              '<td class="cds"><strong class="start-t">0' + (7+i) + ':10</strong><br><strong>11:30</strong></td>' +
              '<td id="YZ_' + train + '" aria-label="' + train + '次列车，硬座票价23.5元，余票' + qty + '">' + qty + '</td>' +
              '<td><button data-book="' + train + '">预订</button></td></tr>';
          }).join('');
          if (fresh && duplicate) body.append(body.lastElementChild.cloneNode(true));
        };
        render(false);
        document.querySelector('#query_ticket').onclick = () => {
          events.push('query');
          render(true);
        };
        body.onclick = e => {
          if (e.target.dataset.book) events.push(e.target.dataset.book);
        };
      },{availability,changedOrigin,duplicate});
      const pane = await ctx.newPage();
      await rail.bringToFront();
      await pane.goto(popupURL);
      await pane.locator('#passengers').waitFor();
      assert.equal(await pane.getAttribute('#mode-preview','aria-pressed'),'true');
      await pane.fill('#passengers','模拟旅客甲');
      await pane.click('#seats button[data-seat="硬座"]');
      if (typed) {
        await pane.fill('#trains',typed);
        assert.match(await pane.innerText('#consent'),/实际/);
      } else {
        await pane.click('#choose-trains');
        for (const train of priority) {
          const option = pane.locator('#train-options button[data-train="' + train + '"]');
          if (train === 'V486') assert.match(await option.innerText(),/深圳(?!东).*广州北/s);
          await option.click();
        }
        if (shot) await pane.locator('body').screenshot({path:'test-results/train-list.png'});
        await pane.click('#apply-trains');
        assert.deepEqual((await pane.inputValue('#trains')).split(/[,，、\s]+/).filter(Boolean),priority);
        for (const selector of ['#route-exceptions','#consent']) {
          const label = await pane.innerText(selector);
          assert.match(label,/V486/);
          assert.match(label,/深圳(?!东).*广州北/s);
        }
        if (shot) await pane.locator('body').screenshot({path:'test-results/train-priority.png'});
      }
      assert.equal(await pane.isChecked('#checked'),false);
      if (simulateAuto) await pane.click('#mode-auto');
      await pane.check('#checked');
      assert.ok(await pane.isEnabled('#start'));
      await rail.bringToFront();
      await pane.click('#start');
      if (expected) {
        await rail.waitForFunction(() => window.events.length >= 2);
        const active = await task();
        assert.equal(active.preview,true);
        assert.equal(active.match.train,expected);
        assert.equal(active.match.from,expected==='V486' ? changedOrigin || '深圳' : '深圳东');
        assert.equal(active.match.seat,'硬座');
        await pane.click('#stop');
        await pane.locator('#stop').waitFor({state:'hidden'});
      } else {
        await pane.locator('#title').filter({hasText:'查票已暂停'}).waitFor();
        assert.match(await pane.innerText('#note'),/没有提交/);
        const stopped = await task();
        assert.equal(stopped.active,simulateAuto);
        assert.equal(stopped.halted,true);
        assert.match(stopped.detail,/车次|区间/);
        if (simulateAuto) {
          assert.equal(stopped.attempts,1);
          assert.equal(stopped.nextAt,undefined);
          assert.equal(stopped.plan,undefined);
          await new Promise(resolve=>setTimeout(resolve,1550));
          assert.equal((await task()).attempts,1);
          assert.equal(await worker.evaluate(()=>self.mockAlerts.length),1);
          await pane.click('#stop');
          await pane.locator('#stop').waitFor({state:'hidden'});
        }
      }
      assert.deepEqual(await rail.evaluate(() => window.events),expected ? ['query',expected] : ['query'],name);
      assert.equal(rail.url(),url);
      assert.equal((await task()).active,false);
      await pane.close();
      await rail.close();
      console.log('Passed:',name);
    }
    await scenario({name:'manual v486 uses actual Shenzhen station',typed:'v486',expected:'V486'});
    await scenario({name:'explicit V486 selected first, one booking',expected:'V486',shot:true});
    await scenario({name:'V486 sold out, try V342 before Z586',availability:{V486:'无'},expected:'V342'});
    await scenario({name:'first two unavailable, use third train',availability:{V486:'候补',V342:'无'},expected:'Z586'});
    await scenario({name:'typed multi-train uses train priority',typed:'V486，v342 Z586',expected:'V486'});
    await scenario({name:'fresh row wins over stale picker',changedOrigin:'深圳北',expected:'V486'});
    await scenario({name:'duplicate train row falls through to next unique train',duplicate:true,expected:'V342'});
    assert.deepEqual(await worker.evaluate(() => self.mockAlerts),[]);
    await scenario({name:'ambiguous duplicate train rows stop safely',typed:'V486',simulateAuto:true,duplicate:true});
    assert.deepEqual(await worker.evaluate(() => self.unexpected),[]);
    assert.deepEqual(errors,[]);
  } finally {
    await ctx.close();
  }
}

main().catch(error => {console.error(error);process.exitCode = 1;});
