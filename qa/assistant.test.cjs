/* Isolated assistant regressions. WebSockets, auth and database writes are mocked. */
const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const {JSDOM} = require(process.env.JSDOM_PATH || 'jsdom');
const agentScript = fs.readFileSync(path.join(__dirname, '../agent-chat.js'), 'utf8');
const uiScript = fs.readFileSync(path.join(__dirname, '../assistant-ui.js'), 'utf8');
const A = '29b5f5a1-68a5-4f3e-9857-727dbf1772a1';
const B = 'eda42632-6452-4bd2-a5ae-8ad15c4cc57b';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const token = (id, suffix = '') => Buffer.from('{}').toString('base64url') + '.' + Buffer.from(JSON.stringify({sub:id,extra:suffix})).toString('base64url') + '.test-signature';
const snapshot = (price = 450, quantity = 1) => ({
  catalog_loaded:true,
  services:[{id:'logo',title:'تصميم شعار',title_en:'Logo design',description:'Two concepts',price,currency:'ILS',pricing_mode:'from',billing_period:'one_time'}],
  cart:[{id:'logo',quantity}],
  totals:{groups:[{currency:'ILS',billing_period:'one_time',amount:price*quantity,hasFrom:true}],quoteCount:0,fromCount:quantity,quantity}
});
async function waitFor(condition, label = 'condition') {
  for (let n=0;n<100;n++) { if (condition()) return; await new Promise(resolve=>setTimeout(resolve,2)); }
  assert.fail('Timed out waiting for '+label);
}

function agentHarness() {
  const connections=[];
  class Socket {
    static CONNECTING=0; static OPEN=1; static CLOSING=2; static CLOSED=3;
    constructor(url) { this.url=String(url); this.readyState=0; this.sent=[]; this.listeners={}; connections.push(this); }
    addEventListener(name, callback) { (this.listeners[name] ||= []).push(callback); }
    emit(name, data={}) { for (const callback of this.listeners[name] || []) callback(data); }
    open() { this.readyState=1; this.emit('open'); }
    send(data) { assert.equal(this.readyState,1); this.sent.push(JSON.parse(data)); }
    receive(value) { this.emit('message',{data:JSON.stringify(value)}); }
    metadata() { this.receive({type:'conversation_initiation_metadata'}); }
    reply(value) { this.receive({type:'agent_response',agent_response_event:{agent_response:value,response_type:'text'}}); }
    close() { this.readyState=3; this.emit('close'); }
  }
  const module={exports:{}};
  vm.runInNewContext(agentScript,{module,URL,WebSocket:Socket,setTimeout,clearTimeout});
  const agent=module.exports.createCompanyChat('public-test-agent');
  return {agent,connections};
}
const contextMessages = socket => socket.sent.filter(message=>message.type==='contextual_update' && message.text.startsWith('SAFA_STORE_CONTEXT: '));
const contextValue = message => JSON.parse(message.text.split('\n')[0].replace('SAFA_STORE_CONTEXT: ',''));

test('Every question receives the latest public catalog and cart before user_message, including a warm socket', async t => {
  const h=agentHarness(); t.after(()=>h.agent.reset());
  let current=snapshot();
  current.customer={email:'must-not-leak@example.test'};
  const first=h.agent.ask('What is in my bag?', 'en', ()=>current);
  const socket=h.connections[0]; socket.open();
  assert.match(socket.url,/wss:\/\/api\.elevenlabs\.io\/v1\/convai\/conversation\?agent_id=public-test-agent/);
  assert.deepEqual(socket.sent[0],{type:'conversation_initiation_client_data',conversation_config_override:{agent:{language:'en'},conversation:{text_only:true}}});
  current=snapshot(600,2); current.access_token='private'; current.services[0].private_note='not-public';
  socket.metadata();
  const one=contextValue(contextMessages(socket)[0]);
  assert.equal(one.services[0].price,600); assert.equal(one.totals.groups[0].amount,1200);
  assert.ok(!JSON.stringify(one).includes('private')); assert.ok(!JSON.stringify(one).includes('customer'));
  assert.equal(socket.sent.at(-2).type,'contextual_update'); assert.equal(socket.sent.at(-1).type,'user_message');
  socket.reply('A real provider answer.'); assert.equal(await first,'A real provider answer.');
  current=snapshot(700,3);
  current.services[0].billing_period='monthly'; current.totals.groups[0].billing_period='monthly';
  const second=h.agent.ask('And now?', 'en', ()=>current);
  assert.equal(h.connections.length,1);
  const two=contextValue(contextMessages(socket)[1]);
  assert.equal(two.totals.groups[0].amount,2100); assert.equal(two.totals.groups[0].billing_period,'monthly');
  assert.equal(socket.sent.at(-2).type,'contextual_update'); assert.equal(socket.sent.at(-1).text,'And now?');
  socket.reply('Updated provider answer.'); assert.equal(await second,'Updated provider answer.');
});

test('Reset cancels a pending turn, ignores stale sockets and removes prior-user memory on reconnect', async t => {
  const h=agentHarness(); t.after(()=>h.agent.reset());
  const first=h.agent.ask('Private question from A', 'en', snapshot());
  const old=h.connections[0]; old.open(); old.metadata(); old.reply('Private answer for A'); await first;
  const pending=h.agent.ask('Second private question', 'en', snapshot());
  const rejected=assert.rejects(pending,error=>error.code==='reset');
  h.agent.reset(); await rejected;
  const next=h.agent.ask('Question from B', 'en', snapshot());
  old.reply('Late private answer');
  const fresh=h.connections[1]; fresh.open(); fresh.metadata();
  assert.ok(!JSON.stringify(fresh.sent).includes('Private'));
  fresh.reply('Answer for B'); assert.equal(await next,'Answer for B');
});

test('Provider errors reject honestly and missing catalog data stays unavailable', async t => {
  const h=agentHarness(); t.after(()=>h.agent.reset());
  const pending=h.agent.ask('Can you quote a price?', 'en');
  const rejected=assert.rejects(pending,error=>error.code==='provider_error');
  const socket=h.connections[0]; socket.open(); socket.receive({type:'ping'}); socket.metadata();
  assert.deepEqual(contextValue(contextMessages(socket)[0]),{catalog_loaded:false,services:[],cart:[],totals:null});
  socket.receive({type:'client_error'}); await rejected;
});

async function uiHarness(options={}) {
  const old=options.floatingOnly ? '' : '<button id="chatToggle" type="button">Footer assistant</button>';
  const dom=new JSDOM('<!doctype html><html lang="en"><body>'+old+'<button data-assistant-open type="button">Floating assistant</button><section id="chatPanel" role="dialog" hidden><small id="chatStatus"></small><button id="chatClose" type="button">Close</button><div id="chatMessages" role="log"></div><form id="chatForm"><input id="chatInput"><button type="submit">Send</button></form><p class="chat-note" data-en="Old notice"></p></section></body></html>',{url:'https://alsafa.online/',runScripts:'outside-only',pretendToBeVisual:true});
  const w=dom.window;
  const state={user:options.user ? {id:options.user} : null,context:snapshot(),calls:[],writes:[],resets:0,storageAccess:0};
  const storage={getItem(){state.storageAccess++;throw Error('Chat must not read local storage.');},setItem(){state.storageAccess++;throw Error('Chat must not write local storage.');},removeItem(){state.storageAccess++;throw Error('Chat must not touch local storage.');}};
  Object.defineProperty(w,'localStorage',{value:storage}); Object.defineProperty(w,'sessionStorage',{value:storage});
  w.fetch=async()=>{throw Error('Unexpected real network request');};
  w.WebSocket=function(){throw Error('Unexpected real provider connection');};
  w.SafaStore={getAssistantContext:()=>state.context};
  w.SafaAuth={ready:Promise.resolve(),getState:()=>({user:state.user}),getAccessToken:()=>options.getToken ? options.getToken(state) : Promise.resolve(token(state.user.id)),client:{from(table){
    assert.equal(table,'customer_chat_messages');
    return {insert(payload){
      const request={payload:JSON.parse(JSON.stringify(payload)),headers:{},signal:null};
      const builder={
        setHeader(name,value){request.headers[name]=value;return builder;},
        abortSignal(signal){request.signal=signal;return builder;},
        then(resolve,reject){return Promise.resolve().then(()=>{state.writes.push(request);return options.insert ? options.insert(request,state) : {error:null};}).then(resolve,reject);}
      };
      return builder;
    }};
  }}};
  w.createCompanyChat=id=>{
    assert.equal(id,'agent_7701m8pxvj7aer6swh0cfev075t1');
    return {ask(question,language,context){return new Promise((resolve,reject)=>state.calls.push({question,language,context,resolve,reject}));},reset(){state.resets++;}};
  };
  w.eval(uiScript);
  await Promise.resolve(); await Promise.resolve();
  const click=selector=>{const element=w.document.querySelector(selector);assert.ok(element,selector);element.click();};
  const ask=async(question='Tell me about the logo service')=>{w.document.querySelector('#chatInput').value=question;w.document.querySelector('#chatForm').dispatchEvent(new w.Event('submit',{bubbles:true,cancelable:true}));await Promise.resolve();await Promise.resolve();};
  const auth=(id,event=id?'SIGNED_IN':'SIGNED_OUT')=>{state.user=id?{id}:null;w.document.dispatchEvent(new w.CustomEvent('safa:auth',{detail:{event,user:state.user}}));};
  return {w,state,click,ask,auth,close:()=>w.close()};
}

test('Floating and footer triggers share aria state, restore focus and show catalog-only suggestions and privacy notices', async t => {
  const h=await uiHarness(); t.after(h.close);
  h.click('[data-assistant-open]');
  assert.equal(h.w.document.querySelector('#chatPanel').hidden,false);
  for (const trigger of h.w.document.querySelectorAll('#chatToggle,[data-assistant-open]')) assert.equal(trigger.getAttribute('aria-expanded'),'true');
  assert.equal(h.w.document.activeElement.id,'chatInput');
  const services=[...h.w.document.querySelectorAll('.chat-suggestion[data-service-id]')];
  assert.deepEqual(services.map(b=>b.dataset.serviceId),['logo']); assert.equal(services[0].textContent,'Logo design');
  assert.match(h.w.document.querySelector('.chat-note').textContent,/Guest messages.*not saved/);
  h.w.document.querySelector('#chatPanel').dispatchEvent(new h.w.KeyboardEvent('keydown',{key:'Escape',bubbles:true}));
  assert.equal(h.w.document.querySelector('#chatPanel').hidden,true);
  assert.ok(h.w.document.activeElement.hasAttribute('data-assistant-open'));
  for (const trigger of h.w.document.querySelectorAll('#chatToggle,[data-assistant-open]')) assert.equal(trigger.getAttribute('aria-expanded'),'false');
  h.click('#chatToggle'); h.click('#chatClose'); assert.equal(h.w.document.activeElement.id,'chatToggle');
  h.auth(A); assert.match(h.w.document.querySelector('.chat-note').textContent,/saved to your account.*authorized AL SAFA staff/);
  h.w.document.documentElement.lang='ar'; h.w.document.dispatchEvent(new h.w.Event('safa:language'));
  assert.match(h.w.document.querySelector('.chat-note').textContent,/فريق الصفا/);
  assert.equal(h.state.storageAccess,0);
});

test('The floating trigger works without the legacy footer control and guests never write an account transcript', async t => {
  const h=await uiHarness({floatingOnly:true}); t.after(h.close);
  h.click('[data-assistant-open]'); await h.ask(); await waitFor(()=>h.state.calls.length===1);
  h.state.context=snapshot(900,2); assert.equal(h.state.calls[0].context().totals.groups[0].amount,1800);
  h.state.calls[0].resolve('A provider response for the guest.');
  await waitFor(()=>h.w.document.querySelector('.chat-message.assistant'));
  assert.equal(h.state.writes.length,0); assert.equal(h.state.storageAccess,0);
});

test('Signed-in messages use pinned JWTs, server-owned identity fields, one conversation and bounded Unicode-safe chunks', async t => {
  const h=await uiHarness({user:A}); t.after(h.close);
  h.click('[data-assistant-open]'); await h.ask('سؤال العميل');
  await waitFor(()=>h.state.calls.length===1 && h.state.writes.length===1);
  const answer='🙂'.repeat(6001)+' <img src=x onerror=alert(1)>';
  h.state.calls[0].resolve(answer);
  await waitFor(()=>h.state.writes.length===3,'question and two response chunks');
  const records=h.state.writes.map(w=>w.payload);
  assert.deepEqual(records.map(r=>r.role),['user','assistant','assistant']);
  assert.equal(records.slice(1).map(r=>r.content).join(''),answer);
  assert.ok(records.every(r=>Array.from(r.content).length<=6000));
  assert.ok(records.every(r=>UUID.test(r.id) && UUID.test(r.conversation_id)));
  assert.equal(new Set(records.map(r=>r.conversation_id)).size,1);
  for (const record of records) assert.deepEqual(Object.keys(record).sort(),['content','conversation_id','id','role']);
  assert.ok(h.state.writes.every(w=>w.headers.Authorization==='Bearer '+token(A)));
  assert.equal(h.w.document.querySelector('.chat-message.assistant').textContent,answer);
  assert.equal(h.w.document.querySelectorAll('#chatMessages img').length,0);
  assert.equal(h.state.storageAccess,0);
});

test('A transcript save failure remains visible without removing or replacing the real answer', async t => {
  const h=await uiHarness({user:A,insert:()=>({error:{message:'database unavailable'}})}); t.after(h.close);
  h.click('[data-assistant-open]'); await h.ask(); await waitFor(()=>h.state.calls.length===1);
  h.state.calls[0].resolve('This is the actual provider answer.');
  await waitFor(()=>!h.w.document.querySelector('.chat-save-status').hidden);
  assert.equal(h.w.document.querySelector('.chat-message.assistant').textContent,'This is the actual provider answer.');
  assert.match(h.w.document.querySelector('.chat-save-status').textContent,/could not be saved.*reply remains visible/);
  assert.equal(h.state.writes.length,1);
  assert.equal(h.w.document.querySelector('#chatForm button[type=submit]').disabled,false);
});

test('Changing customers while a reply is pending clears history and prevents late output or writes for the new account', async t => {
  const h=await uiHarness({user:A}); t.after(h.close);
  h.click('[data-assistant-open]'); await h.ask('Private customer A question');
  await waitFor(()=>h.state.calls.length===1 && h.state.writes.length===1);
  const oldConversation=h.state.writes[0].payload.conversation_id;
  h.auth(B); assert.ok(h.state.resets>=1);
  assert.ok(!h.w.document.querySelector('#chatMessages').textContent.includes('Private customer A'));
  h.state.calls[0].resolve('Late private customer A answer');
  await new Promise(resolve=>setTimeout(resolve,5));
  assert.ok(!h.w.document.querySelector('#chatMessages').textContent.includes('Late private'));
  assert.equal(h.state.writes.length,1);
  await h.ask('Customer B question'); await waitFor(()=>h.state.calls.length===2 && h.state.writes.length===2);
  h.state.calls[1].resolve('Customer B answer'); await waitFor(()=>h.state.writes.length===3);
  assert.ok(h.state.writes.slice(1).every(w=>w.headers.Authorization==='Bearer '+token(B)));
  assert.notEqual(h.state.writes[1].payload.conversation_id,oldConversation);
  assert.ok(h.state.writes.slice(1).every(w=>!w.payload.content.includes('customer A')));
});

test('A session switch during token acquisition cancels persistence rather than binding an old question to a new user', async t => {
  let finishToken;
  const h=await uiHarness({user:A,getToken:()=>new Promise(resolve=>{finishToken=resolve;})}); t.after(h.close);
  h.click('[data-assistant-open]'); await h.ask('Old account question');
  await waitFor(()=>finishToken && h.state.calls.length===1);
  h.auth(B); finishToken(token(B)); h.state.calls[0].resolve('Old account answer');
  await new Promise(resolve=>setTimeout(resolve,10));
  assert.equal(h.state.writes.length,0);
  assert.ok(!h.w.document.querySelector('#chatMessages').textContent.includes('Old account'));
});

test('A mismatched token fails closed even if a delayed auth event still shows the previous identity', async t => {
  const h=await uiHarness({user:A,getToken:()=>Promise.resolve(token(B))}); t.after(h.close);
  h.click('[data-assistant-open]'); await h.ask(); await waitFor(()=>h.state.calls.length===1);
  h.state.calls[0].resolve('Visible reply without a misattributed transcript.');
  await waitFor(()=>!h.w.document.querySelector('.chat-save-status').hidden);
  assert.equal(h.state.writes.length,0);
  assert.match(h.w.document.querySelector('.chat-message.assistant').textContent,/Visible reply/);
});

test('A provider failure is shown as a notice and is never stored as an invented assistant answer', async t => {
  const h=await uiHarness({user:A}); t.after(h.close);
  h.click('[data-assistant-open]'); await h.ask(); await waitFor(()=>h.state.calls.length===1);
  h.state.calls[0].reject(Error('provider offline'));
  await waitFor(()=>h.w.document.querySelector('#chatMessages').textContent.includes('did not return a reply'));
  await waitFor(()=>h.state.writes.length===1);
  assert.deepEqual(h.state.writes.map(w=>w.payload.role),['user']);
  assert.equal(h.w.document.querySelectorAll('.chat-message.assistant').length,0);
  assert.equal(h.w.document.querySelector('#chatForm button[type=submit]').disabled,false);
});

test('Slow database writes preserve user/assistant turn order without blocking the next visible reply', async t => {
  let finishFirst;
  const h=await uiHarness({user:A,insert:(_request,state)=>state.writes.length===1 ? new Promise(resolve=>{finishFirst=resolve;}) : {error:null}}); t.after(h.close);
  h.click('[data-assistant-open]'); await h.ask('First question');
  await waitFor(()=>h.state.writes.length===1 && h.state.calls.length===1);
  h.state.calls[0].resolve('First answer');
  await waitFor(()=>!h.w.document.querySelector('#chatForm button[type=submit]').disabled);
  await h.ask('Second question'); await waitFor(()=>h.state.calls.length===2);
  h.state.calls[1].resolve('Second answer');
  await waitFor(()=>h.w.document.querySelectorAll('.chat-message.assistant').length===2);
  assert.equal(h.state.writes.length,1);
  finishFirst({error:null}); await waitFor(()=>h.state.writes.length===4);
  assert.deepEqual(h.state.writes.map(w=>w.payload.content),['First question','First answer','Second question','Second answer']);
});

test('Token refresh preserves the same conversation; logout clears it and aborts outstanding storage', async t => {
  let finishWrite;
  const h=await uiHarness({user:A,insert:()=>new Promise(resolve=>{finishWrite=resolve;})}); t.after(h.close);
  h.click('[data-assistant-open]'); await h.ask('Same account question');
  await waitFor(()=>h.state.writes.length===1 && h.state.calls.length===1);
  const resets=h.state.resets;
  h.auth(A,'TOKEN_REFRESHED'); assert.equal(h.state.resets,resets);
  assert.match(h.w.document.querySelector('#chatMessages').textContent,/Same account question/);
  h.auth(null); assert.equal(h.state.writes[0].signal.aborted,true);
  finishWrite({error:{message:'aborted'}}); h.state.calls[0].resolve('Late response after logout');
  await new Promise(resolve=>setTimeout(resolve,5));
  assert.equal(h.w.document.querySelectorAll('.chat-message.assistant').length,0);
  assert.ok(!h.w.document.querySelector('#chatMessages').textContent.includes('Same account question'));
  assert.match(h.w.document.querySelector('.chat-note').textContent,/Guest messages/);
});
