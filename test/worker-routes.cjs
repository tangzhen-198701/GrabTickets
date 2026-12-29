// No browser or network. Exercise the worker's boundary to the checkout page.
const assert = require('node:assert/strict');
const localURL = name => 'chrome-extension://test/'+name;
let task, receive;
const listen = {addListener(){}}, noop = async()=>{};
globalThis.chrome = {
 runtime:{id:'test', getURL:localURL, onMessage:{addListener(fn){receive=fn;}}},
 storage:{local:{get:async()=>({}), setAccessLevel:noop}, session:{
   get:async()=>({task:structuredClone(task)}),set:async obj=>{task=structuredClone(obj.task);},remove:noop
 }},
 alarms:{onAlarm:listen,clear:noop,create:noop},tabs:{onRemoved:listen},
 notifications:{onClicked:listen,create:noop},
 action:{setBadgeText:noop,setBadgeBackgroundColor:noop,setTitle:noop}
};
require('../browser-extension/background.js');
const ask = (path,msg)=>new Promise(resolve=>receive(msg,{id:'test',tab:{id:1},frameId:0,url:'https://kyfw.12306.cn/otn/'+path}, resolve));
const plan = {from:'深圳东',to:'广州北',date:'2099-12-31',passengers:['测试甲'],seats:['硬座'],
  trains:['V486','V342'],stationMode:'train',routes:[]};
const setup = () => {task = {id:'A',auto:true,active:true,tabId:1,doc:'search',phase:'querying',attempts:1,
  plan:structuredClone(plan),alerts:{},created:Date.now(),updated:Date.now()};};
const result = match => ask('leftTicket/init',{id:'A',doc:'search',op:'results',attempt:1,match});
const arrive = () => ask('confirmPassenger/initDc',{op:'hello',doc:'checkout'});
(async()=>{
 for (const [train,from] of [['V486','深圳'],['V342','深圳东']]) {
   setup();
   const match = {train,from,to:'广州北',seat:'硬座'};
   assert.equal((await result(match)).approved,true);
   const ready = await arrive();
   assert.equal(ready.prepare,true);
   assert.equal(ready.plan.from,from);
   assert.equal(ready.plan.to,'广州北');
   assert.deepEqual(ready.plan.trains,[train]);
   assert.equal((await arrive()).prepare,undefined);
 }
 for(const override of [{train:'V4860'},{from:'深圳?'},{to:'深圳'},{seat:'硬卧'},{from:undefined}]){
    setup();
    const reply = await result({train:'V486',from:'深圳',to:'广州北',seat:'硬座',...override});
    assert.ok(!reply.approved);
    assert.equal(task.halted,true);
    assert.ok(!(await arrive()).prepare);
 }
 setup();
 await result({train:'V486',from:'深圳',to:'广州北',seat:'硬座'});
 task.match.from='深圳北';
 assert.ok(!(await arrive()).prepare);
 assert.equal(task.halted,true);
 console.log('Worker verified per-train checkout, unexpected station/seat, tampering and duplicate arrival.');
})().catch(e=>{console.error(e);process.exitCode=1;});
