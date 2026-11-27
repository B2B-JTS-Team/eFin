import { states, channels, actors, greeting, agentGreeting, pstn, phoneLink, newCall,
  requestHandoff, acceptHandoff, endCall, handleMessage, duration, seedCalls } from './calls.mjs';

const BASE = 'https://www.efin.finance/th';
const FAQ = BASE + '/all-faq';
const PRIVACY = BASE + '/privacy-policy';
const storePrefix = 'efin-voice-call-v1:';
const app = document.querySelector('#app');
const voice = document.querySelector('#voice-dialog');
const detail = document.querySelector('#record-dialog');
const toast = document.querySelector('#toast');
const formatter = new Intl.DateTimeFormat('th-TH', { timeZone: 'Asia/Bangkok', dateStyle: 'short', timeStyle: 'short' });
const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok', dateStyle: 'short' });
const renderClock = new Intl.DateTimeFormat('th-TH', { timeZone: 'Asia/Bangkok', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
const memory = new Map();
const page = location.pathname.split('/').filter(Boolean)[0] || 'home';
const view = ['dashboard', 'knowledge'].includes(page) ? page : 'home';
const search = { text: '', channel: '', state: '', days: 'all', knowledge: '' };
let unavailable = false;
let voiceId = null;
let detailId = null;
let suggested = '';
let voiceEnabled = false;
let recognition = null;
let listening = false;
let muteCancel = false;
let toastTimer;
let knowledge = [];

try {
  const corpus = await fetch('/efin-rag-th.jsonl');
  if (!corpus.ok) throw new Error('Knowledge unavailable');
  knowledge = (await corpus.text()).trim().split(/\r?\n/).filter(Boolean).map(line => JSON.parse(line));
} catch {
  unavailable = true;
}

const icons = {
  phone: '<path d="M22 16.9v3a2 2 0 0 1-2.2 2 18.1 18.1 0 0 1-7.9-2.8 17.7 17.7 0 0 1-5.5-5.5 18.1 18.1 0 0 1-2.8-7.9A2 2 0 0 1 5.6 3h3a2 2 0 0 1 2 1.7l.5 2.8a2 2 0 0 1-.5 2.1l-1.3 1.3a14 14 0 0 0 5.5 5.5l1.3-1.3a2 2 0 0 1 2.1-.5l2.8.5a2 2 0 0 1 1 1.8Z"/>',
  sound: '<path d="M3 10v4m4-7v10m5-14v18m5-14v10m4-7v4"/>',
  grid: '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
  book: '<path d="M12 5v15M3 4h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5v15h-5a4 4 0 0 0-4 2 4 4 0 0 0-4-2H3z"/>',
  shield: '<path d="M12 22s7-3 7-10V5l-7-3-7 3v7c0 7 7 10 7 10Z"/><path d="m9 12 2 2 4-4"/>',
  account: '<rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 1 1 8 0v4m-4 4v2"/>',
  bag: '<path d="m4 7 8-4 8 4v10l-8 4-8-4V7Zm0 0 8 4 8-4m-8 4v10m4-16-8 4"/>',
  sparkle: '<path d="M12 2c0 6 4 10 10 10-6 0-10 4-10 10 0-6-4-10-10-10 6 0 10-4 10-10Zm6 1v4m-2-2h4"/>',
  chart: '<path d="M3 4v16h18M7 15l4-4 4 2 5-6"/><path d="M17 7h3v3"/>',
  headset: '<path d="M3 14v-2a9 9 0 0 1 18 0v5a4 4 0 0 1-4 4h-3M3 14a2 2 0 0 1 2-2h2v6H5a2 2 0 0 1-2-2Zm18 0a2 2 0 0 0-2-2h-2v6h2a2 2 0 0 0 2-2Z"/>',
  search: '<circle cx="10.8" cy="10.8" r="6.3"/><path d="m16 16 4.5 4.5"/>',
  download: '<path d="M12 3v12m-4-4 4 4 4-4M4 16v4a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-4"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  mic: '<rect x="9" y="3" width="6" height="12" rx="3"/><path d="M5 11v1a7 7 0 0 0 14 0v-1m-7 8v3m-3 0h6"/>',
  check: '<path d="m5 12 4 4L19 6"/>',
  swap: '<path d="M4 8h15m-4-4 4 4-4 4M20 16H5m4-4-4 4 4 4"/>',
  clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'
};
const icon = name => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[name] + '</svg>';
const chip = (name, color = '') => '<span class="icon-chip ' + color + '">' + icon(name) + '</span>';
const escape = value => String(value ?? '').replace(/[&<>"']/g, char =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[char]);
const stamp = seconds => [Math.floor(seconds / 60), seconds % 60].map(time => String(time).padStart(2, '0')).join(':');
const shortDate = value => formatter.format(new Date(value));
const badge = state => '<span class="badge ' + state + '">' + states[state] + '</span>';
const btn = (caption, action, style = 'secondary', pic = '', data = '') =>
  '<button type="button" class="btn ' + style + '" data-action="' + action + '" ' + data + '>' + (pic ? icon(pic) : '') + caption + '</button>';
const officialLink = (name, url) => '<a href="' + escape(url) + '" target="_blank" rel="noopener noreferrer">' + name + '</a>';

function notice(message) {
  toast.textContent = message;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.textContent = ''; }, 4200);
}

function put(call, quiet = false) {
  memory.set(call.id, call);
  try {
    localStorage.setItem(storePrefix + call.id, JSON.stringify(call));
  } catch {
    if (!quiet) notice('เบราว์เซอร์เก็บประวัติไม่ได้ ประวัติจะอยู่จนกว่าจะปิดหน้านี้');
  }
}

function getCall(id) {
  try {
    const value = localStorage.getItem(storePrefix + id);
    if (value) return JSON.parse(value);
  } catch { /* retain the in-memory copy */ }
  return memory.get(id);
}

function allCalls() {
  let ids = [...memory.keys()];
  try {
    ids = [...new Set([...ids, ...Object.keys(localStorage).filter(key => key.startsWith(storePrefix)).map(key => key.slice(storePrefix.length))])];
  } catch { /* keep the in-memory IDs */ }
  return ids.map(getCall).filter(Boolean).sort((first, second) => second.startedAt.localeCompare(first.startedAt));
}

for (const sample of seedCalls(knowledge)) {
  if (!getCall(sample.id)) put(sample, true);
}

function shell(content) {
  const nav = [
    ['home', '/', 'phone', 'ศูนย์ช่วยเหลือ'],
    ['dashboard', '/dashboard', 'grid', 'แดชบอร์ดสาย'],
    ['knowledge', '/knowledge', 'book', 'ฐานความรู้ RAG']
  ];
  return `<header class="topbar"><div class="wrap">
      <a class="brand" href="/"><img src="/efin-wordmark.webp" alt="efin.finance"><span>Voice Support</span></a>
      <nav class="nav" aria-label="เมนูหลัก">${nav.map(([id, href, picture, label]) =>
        `<a href="${href}" ${id === view ? 'aria-current="page"' : ''}>${icon(picture)}${label}</a>`).join('')}</nav>
    </div></header>
    <main id="main">${content}</main>
    <footer class="bottom"><div class="wrap">
      <span>efin Voice Support · ต้นแบบศูนย์ช่วยเหลือ</span>
      <span class="bottom-links">${officialLink('เว็บไซต์ efin.finance', BASE)}${officialLink('ความเป็นส่วนตัว', PRIVACY)}</span>
    </div></footer>`;
}

function waveform() {
  const heights = [7,12,9,18,14,26,17,38,21,45,30,62,39,73,51,83,58,68,42,57,28,45,23,34,17,25,13,19,9,12,6];
  return '<div class="wave" aria-hidden="true">' + heights.map((height, index) =>
    `<i style="--h:${height}px;--o:${Math.min(1, 0.25 + Math.min(index, heights.length - index - 1) / 17).toFixed(2)}"></i>`).join('') + '</div>';
}

function homePage() {
  const topics = [
    ['account', '', 'บัญชีและการเข้าสู่ระบบ', 'ล็อกอิน รหัสผ่าน และ OTP', 'เข้าสู่ระบบไม่ได้ต้องทำอย่างไร'],
    ['bag', 'mint', 'แพ็กเกจและการชำระเงิน', 'เปรียบเทียบแผนและตรวจสิทธิ์', 'มีแพ็กเกจอะไรบ้าง'],
    ['sparkle', 'violet', 'efinAI และเครดิต', 'การใช้งานผู้ช่วย AI และโควตา', 'efinAI ใช้ทำอะไรได้บ้าง'],
    ['chart', 'amber', 'กราฟและเครื่องมือ', 'ชาร์ต อินดิเคเตอร์ และ efin Scan', 'ดูกราฟและอินดิเคเตอร์ตรงไหน']
  ];
  return `<section class="hero"><div class="wrap hero-grid">
      <div>
        <div class="eyebrow"><span class="indicator"></span> EFIN VOICE SUPPORT</div>
        <h1>ศูนย์ช่วยเหลือลูกค้า<span>efin.finance</span></h1>
        <p>ถามเรื่องบัญชี แพ็กเกจ หรือการใช้งานกับผู้ช่วยเสียงภาษาไทย หากต้องให้พนักงานดูต่อ บทสนทนาจะติดไปกับสายเดิม</p>
        <div class="hero-actions">
          ${btn('ทดลองโทรผ่านเว็บ', 'start', 'primary', 'headset')}
          <a class="btn secondary" href="${phoneLink}">${icon('phone')} โทร ${pstn}</a>
        </div>
        <p class="privacy">${icon('shield')} การทดลองใช้ข้อมูลตัวอย่าง ส่วนเบอร์โทรเป็นของศูนย์ช่วยเหลือ efin</p>
      </div>
      <div class="console">
        <div class="console-head"><span class="console-title">${icon('sound')} efin Voicebot</span><span class="demo-pill">WEB DEMO</span></div>
        <div class="wavebox">
          <span class="orb">${icon('sound')}</span>
          ${waveform()}
          <strong>วันนี้ให้ช่วยเรื่องอะไรคะ</strong>
          <p>พูดภาษาไทย หรือพิมพ์คำถามระหว่างทดลอง</p>
        </div>
        <div class="console-foot"><span class="ready">${unavailable ? 'คลังความรู้โหลดไม่สำเร็จ' : 'พร้อมทดลองสนทนา'}</span><span>ภาษาไทย · TH</span></div>
      </div>
    </div></section>
    <section class="support"><div class="wrap">
      <div class="section-heading"><div><h2>เรื่องที่ช่วยได้</h2><p>เลือกหัวข้อเพื่อเริ่มทดลองถามผู้ช่วยเสียง</p></div><a class="btn ghost" href="${FAQ}" target="_blank" rel="noopener noreferrer">คำถามที่พบบ่อยของ efin</a></div>
      <div class="topics">${topics.map(([picture, color, title, label, question]) =>
        `<button type="button" class="topic" data-action="start" data-question="${escape(question)}">
          ${chip(picture, color)}<strong>${title}</strong><small>${label}</small></button>`).join('')}</div>
    </div></section>`;
}

function options(entries, picked) {
  return entries.map(([key, label]) => '<option value="' + escape(key) + '"' +
    (key === picked ? ' selected' : '') + '>' + escape(label) + '</option>').join('');
}

function dateCalls() {
  const calls = allCalls();
  if (search.days === 'today') return calls.filter(call => dayKey.format(new Date(call.startedAt)) === dayKey.format(new Date()));
  if (search.days === '7') {
    const bangkokNow = new Date(Date.now() + 7 * 3600000);
    const boundary = Date.UTC(bangkokNow.getUTCFullYear(), bangkokNow.getUTCMonth(), bangkokNow.getUTCDate() - 6) - 7 * 3600000;
    return calls.filter(call => Date.parse(call.startedAt) >= boundary);
  }
  return calls;
}

function visibleCalls() {
  const query = search.text.toLowerCase().trim();
  return dateCalls().filter(call => (!search.channel || call.channel === search.channel) &&
    (!search.state || call.state === search.state) &&
    (!query || [call.id, call.topic, call.caller, ...call.events.filter(event => event.actor !== 'system').map(event => event.text)]
      .some(value => value.toLowerCase().includes(query))));
}

function statsMarkup() {
  const calls = dateCalls();
  const metrics = [
    ['phone', '', 'สายทั้งหมด', calls.length, 'รวมสายเว็บและสายโทรเข้า'],
    ['sound', 'mint', 'กำลังสนทนา', calls.filter(call => call.state === 'bot' || call.state === 'agent').length, 'อยู่กับบอตหรือพนักงาน'],
    ['swap', 'violet', 'ส่งต่อพนักงาน', calls.filter(call => call.transferred).length, 'รวมสายที่ยังอยู่ในคิว'],
    ['check', 'amber', 'บอตจบสายได้', calls.filter(call => call.outcome === 'bot_resolved').length, 'จบการสนทนาโดยบอต']
  ];
  return metrics.map(([picture, color, name, number, subtitle]) =>
    `<article class="stat"><div class="stat-top">${chip(picture, color)}${name}</div><strong>${number}</strong><p>${subtitle}</p></article>`).join('');
}

function tableMarkup() {
  const calls = visibleCalls();
  if (!calls.length) return '<p class="empty">ไม่มีสายที่ตรงกับตัวกรอง</p>';
  return `<div class="table-scroll"><table aria-label="ประวัติสายเข้า">
    <thead><tr><th scope="col">สาย / ผู้ติดต่อ</th><th scope="col">หัวข้อ</th><th scope="col">ช่องทาง</th><th scope="col">สถานะ</th><th scope="col">เวลาเริ่ม</th><th scope="col">ระยะเวลา</th></tr></thead>
    <tbody>${calls.map(call => `<tr>
      <td><button type="button" class="row-title" data-action="detail" data-id="${escape(call.id)}">${escape(call.id)}</button><span class="row-sub">${escape(call.caller)}</span></td>
      <td>${escape(call.topic)}</td><td>${icon(call.channel === 'web' ? 'sound' : 'phone')} ${channels[call.channel]}</td>
      <td>${badge(call.state)}</td><td>${shortDate(call.startedAt)}</td><td data-duration="${escape(call.id)}">${stamp(duration(call))}</td>
    </tr>`).join('')}</tbody></table></div><div class="table-foot">แสดง ${calls.length} สาย</div>`;
}

function dashboardPage() {
  return `<div class="wrap page">
    <header class="page-head">
      <div><p class="page-caption">INBOUND OPERATIONS</p><h1>แดชบอร์ดสายเข้า</h1><p>เปิดดูบทสนทนาตั้งแต่บอตรับสายจนถึงพนักงานและการวางสาย</p></div>
      <div class="button-row">${btn('ดาวน์โหลด CSV', 'csv', 'secondary', 'download')}${btn('จำลองสายโทรเข้า', 'simulate', 'primary', 'phone')}</div>
    </header>
    <p class="demo-note">${icon('info')} ข้อมูลตัวอย่างและสายทดลองเก็บอยู่ในเบราว์เซอร์นี้</p>
    <section class="stats" id="stats" aria-label="สรุปสายเข้า">${statsMarkup()}</section>
    <section class="panel" aria-labelledby="calls-heading">
      <div class="panel-top"><h2 id="calls-heading">รายการสายและประวัติสนทนา</h2><small>เวลาไทย · Asia/Bangkok</small></div>
      <div class="filters">
        <label class="search-field">${icon('search')}<input type="search" data-filter="text" aria-label="ค้นหาสายและบทสนทนา" placeholder="ค้นหา Call ID หัวข้อ หรือข้อความ"></label>
        <label><select data-filter="channel" aria-label="ช่องทาง">${options([['','ทุกช่องทาง'], ...Object.entries(channels)], search.channel)}</select></label>
        <label><select data-filter="state" aria-label="สถานะ">${options([['','ทุกสถานะ'], ...Object.entries(states)], search.state)}</select></label>
        <label><select data-filter="days" aria-label="ช่วงเวลา">${options([['all','ทุกช่วงเวลา'],['today','วันนี้'],['7','7 วันล่าสุด']], search.days)}</select></label>
      </div>
      <div id="calls-list">${tableMarkup()}</div>
    </section>
  </div>`;
}

function knowledgeMarkup() {
  const query = search.knowledge.trim().toLowerCase();
  const results = knowledge.filter(record => [record.category, record.title, record.answer, ...record.keywords].some(term => term.toLowerCase().includes(query)));
  if (!results.length) return '<p class="empty">' + (unavailable ? 'โหลดฐานความรู้ไม่สำเร็จ กรุณารีเฟรชหน้า' : 'ไม่พบหัวข้อที่ตรงกับคำค้น') + '</p>';
  return results.map(record => `<article class="knowledge-card">
    <span class="badge ${record.action === 'handoff' ? 'queue' : 'bot'}">${escape(record.category)}</span>
    <h2>${escape(record.title)}</h2><p>${escape(record.answer)}</p>
    <a href="${escape(record.source_url)}" target="_blank" rel="noopener noreferrer">${escape(record.source_title)}</a>
    ${record.kind === 'prototype_policy' ? '<span class="row-sub">แนวตอบของบอตต้นแบบ</span>' : ''}
  </article>`).join('');
}

function knowledgePage() {
  return `<div class="wrap page">
    <header class="page-head">
      <div><p class="page-caption">VOICEBOT KNOWLEDGE</p><h1>ฐานความรู้ RAG</h1><p>${knowledge.length} หัวข้อภาษาไทย พร้อมแหล่งอ้างอิงและเงื่อนไขส่งต่อพนักงาน</p></div>
      <a class="btn primary" href="/efin-rag-th.jsonl" download>${icon('download')} ดาวน์โหลด JSONL</a>
    </header>
    <p class="demo-note">${icon('info')} ตรวจแหล่งอ้างอิง 27 พ.ย. 2569 · ชุดข้อมูลสาธารณะและแนวตอบสำหรับต้นแบบ</p>
    <div class="panel knowledge-top"><label class="search-field">${icon('search')}<input type="search" data-filter="knowledge" aria-label="ค้นหาฐานความรู้" placeholder="ค้นหาหัวข้อ เช่น เข้าสู่ระบบ แพ็กเกจ หรือเครดิต"></label></div>
    <section class="knowledge-grid" aria-label="หัวข้อในฐานความรู้" id="knowledge-grid">${knowledgeMarkup()}</section>
  </div>`;
}

document.title = (view === 'dashboard' ? 'แดชบอร์ดสายเข้า' : view === 'knowledge' ? 'ฐานความรู้ RAG' : 'ศูนย์ช่วยเหลือลูกค้า') + ' | efin Voice Support';
app.innerHTML = shell(view === 'dashboard' ? dashboardPage() : view === 'knowledge' ? knowledgePage() : homePage());

function updateDashboard() {
  if (view !== 'dashboard') return;
  document.querySelector('#stats').innerHTML = statsMarkup();
  document.querySelector('#calls-list').innerHTML = tableMarkup();
}

function eventMarkup(event) {
  const label = actors[event.actor];
  return `<article class="msg ${event.actor}">
    <div class="msg-meta"><span>${label}</span><time datetime="${escape(event.at)}">${renderClock.format(new Date(event.at))}</time></div>
    <div>${escape(event.text)}</div>
    ${event.source ? `<a class="source-link" href="${escape(event.source)}" target="_blank" rel="noopener noreferrer">ดูแหล่งอ้างอิง</a>` : ''}
  </article>`;
}

function thread(call, live) {
  return `<div class="thread" role="${live ? 'log' : 'region'}" aria-label="บทสนทนาและเหตุการณ์ของสาย" tabindex="0">${call.events.map(eventMarkup).join('')}</div>`;
}

function dialogHead(id, title, subtitle, action) {
  return `<div class="dialog-top"><div><h2 id="${id}">${title}</h2><p>${subtitle}</p></div>
    <button type="button" class="icon-btn" data-action="${action}" aria-label="ปิด">${icon('close')}</button></div>`;
}

function showVoiceStart(question) {
  suggested = question || '';
  const existing = allCalls().find(call => call.channel === 'web' && call.id.startsWith('EF-W-') && !call.endedAt);
  if (existing) voiceId = existing.id;
  if (existing) {
    renderVoice(true);
  } else {
    voiceId = null;
    voiceEnabled = false;
    voice.innerHTML = dialogHead('voice-heading', 'ทดลองสายผ่านเว็บ', 'efin Voicebot · ภาษาไทย', 'close-voice') +
      `<div class="dialog-body">
        <p class="start-copy">คุยกับบอตด้วยเสียงหรือพิมพ์ข้อความ แล้วเปิดประวัติได้จากแดชบอร์ด ระบบจะเก็บข้อความในเบราว์เซอร์นี้ กรุณาใช้ข้อมูลสมมติ</p>
        <label class="consent"><input type="checkbox" id="voice-consent"><span>เปิดโหมดเสียง เบราว์เซอร์อาจส่งเสียงไปยังบริการถอดเสียงของผู้ให้บริการเบราว์เซอร์ระหว่างกดใช้ไมค์</span></label>
        ${btn('เริ่มทดลองสนทนา', 'connect', 'primary', 'phone')}
      </div>`;
  }
  if (!voice.open) voice.showModal();
}

function renderVoice(scroll = false) {
  const call = getCall(voiceId);
  if (!call) return;
  const previousValue = voice.querySelector('input[name=message]')?.value;
  const active = call.state === 'bot' || call.state === 'agent';
  const audioAvailable = Boolean(window.SpeechRecognition || window.webkitSpeechRecognition);
  const showMic = active && voiceEnabled && audioAvailable;
  voice.innerHTML = dialogHead('voice-heading', 'สายทดลอง efin Voicebot', escape(call.id) + ' · ' + channels[call.channel], 'close-voice') +
    `<div class="dialog-body">
      <div class="statusline">${badge(call.state)}<span data-duration="${escape(call.id)}">${stamp(duration(call))}</span></div>
      ${thread(call, true)}
      ${active ? `<form class="composer" id="voice-message"><input name="message" aria-label="ข้อความถึงผู้ช่วย" placeholder="พิมพ์คำถามของคุณ" maxlength="500" autocomplete="off" value="${escape(previousValue ?? suggested)}" required><button class="btn primary" type="submit">ส่งข้อความ</button></form>` : ''}
      <div class="dialog-actions">
        ${showMic ? btn(listening ? 'หยุดฟัง' : 'ใช้ไมค์', 'mic', 'secondary', 'mic') : ''}
        ${call.state === 'bot' ? btn('ขอคุยกับพนักงาน', 'voice-handoff', 'secondary', 'headset') : ''}
        ${call.state === 'queue' ? btn('จำลองพนักงานรับสาย', 'voice-accept', 'primary', 'headset') : ''}
        ${call.state === 'agent' ? btn('จำลองพนักงานปิดเคส', 'voice-resolve', 'secondary', 'check') : ''}
        ${call.endedAt ? '<a class="btn secondary" href="/dashboard">ดูในแดชบอร์ด</a>' : btn('วางสาย', 'voice-end', 'danger', 'phone')}
      </div>
      <p class="helper">${call.endedAt ? 'บันทึกบทสนทนาและการส่งต่อไว้ใต้ Call ID นี้แล้ว' : voiceEnabled && !audioAvailable ? 'เบราว์เซอร์นี้รองรับการพิมพ์ข้อความสำหรับการทดลอง' : 'ใช้ข้อมูลสมมติ และเว้นรหัสผ่าน OTP หรือเลขบัตร'}</p>
    </div>`;
  if (scroll) {
    const area = voice.querySelector('.thread');
    area.scrollTop = area.scrollHeight;
  }
}

function createCall(channel) {
  const suffix = (globalThis.crypto?.randomUUID?.() || Date.now().toString(36) + Math.random().toString(36).slice(2)).slice(0, 8).toUpperCase();
  const call = newCall({ id: 'EF-' + (channel === 'web' ? 'W' : 'P') + '-' + suffix, channel,
    caller: channel === 'web' ? 'ผู้ใช้เว็บ' : '08• ••• 4420 (จำลอง)' });
  put(call);
  return call;
}

function showDetail(id, open = true) {
  const call = getCall(id);
  if (!call) return;
  detailId = id;
  const hasPstnActions = call.channel === 'pstn' && !call.endedAt;
  const previousScroll = detail.querySelector('.thread')?.scrollTop ?? 0;
  detail.innerHTML = dialogHead('record-heading', 'รายละเอียดสาย ' + escape(call.id), escape(call.topic), 'close-detail') +
    `<div class="dialog-body">
      <div class="statusline">${badge(call.state)}<span class="badge">${call.transferred ? 'มีการส่งต่อ' : 'บอตรับสาย'}</span></div>
      <dl class="detail-meta">
        <div><dt>ช่องทาง</dt><dd>${channels[call.channel]}</dd></div>
        <div><dt>เริ่มสาย</dt><dd>${shortDate(call.startedAt)}</dd></div>
        <div><dt>ระยะเวลา</dt><dd data-duration="${escape(call.id)}">${stamp(duration(call))}</dd></div>
      </dl>
      ${thread(call, false)}
      ${hasPstnActions && call.state !== 'queue' ? `<form id="phone-message" class="composer"><input name="message" maxlength="500" autocomplete="off" placeholder="จำลองข้อความลูกค้า" aria-label="จำลองข้อความลูกค้า" required><button class="btn primary" type="submit">ส่งข้อความ</button></form>` : ''}
      <div class="dialog-actions">
        ${hasPstnActions && call.state === 'bot' ? btn('ส่งต่อพนักงาน', 'call-handoff', 'secondary', 'swap') : ''}
        ${hasPstnActions && call.state === 'queue' ? btn('จำลองพนักงานรับสาย', 'call-accept', 'primary', 'headset') : ''}
        ${hasPstnActions && call.state === 'agent' ? btn('จำลองพนักงานปิดเคส', 'call-resolve', 'secondary', 'check') : ''}
        ${hasPstnActions ? btn('จำลองลูกค้าวางสาย', 'call-end', 'danger', 'phone') : ''}
        ${btn('ดาวน์โหลดบทสนทนา JSON', 'download-call', 'secondary', 'download')}
      </div>
    </div>`;
  const area = detail.querySelector('.thread');
  area.scrollTop = open ? 0 : Math.max(previousScroll, area.scrollHeight);
  if (open && !detail.open) detail.showModal();
}

function speak(text) {
  if (!voiceEnabled || listening || !window.speechSynthesis || !text) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = 'th-TH';
  utterance.rate = 0.93;
  const thai = window.speechSynthesis.getVoices().find(item => item.lang.toLowerCase().startsWith('th'));
  if (thai) utterance.voice = thai;
  window.speechSynthesis.speak(utterance);
}

function closeVoice() {
  muteCancel = true;
  recognition?.abort();
  recognition = null;
  listening = false;
  window.speechSynthesis?.cancel();
  voice.close();
}

function postMessage(isWeb, message) {
  const call = getCall(isWeb ? voiceId : detailId);
  if (!call) return;
  const reply = handleMessage(call, message, knowledge);
  if (!reply) return;
  suggested = '';
  put(call);
  if (isWeb) {
    const previous = voice.querySelector('input[name=message]');
    if (previous) previous.value = '';
    renderVoice(true);
    voice.querySelector('input[name=message]')?.focus();
    speak(reply);
  } else {
    updateDashboard();
    showDetail(call.id, false);
    detail.querySelector('input[name=message]')?.focus();
  }
}

function microphone() {
  const Speech = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!Speech || !voiceEnabled) return;
  if (listening) {
    recognition?.stop();
    return;
  }
  window.speechSynthesis?.cancel();
  const session = new Speech();
  recognition = session;
  muteCancel = false;
  let transcript = '';
  session.lang = 'th-TH';
  session.interimResults = false;
  session.onresult = event => { transcript = event.results[0][0].transcript; };
  session.onerror = event => {
    if (event.error !== 'aborted') notice('ใช้ไมค์ไม่ได้ในตอนนี้ พิมพ์ข้อความต่อในสายเดิมได้');
  };
  session.onend = () => {
    if (recognition !== session) return;
    listening = false;
    recognition = null;
    if (!voice.open || muteCancel) return;
    if (transcript) postMessage(true, transcript);
    else renderVoice(true);
  };
  try {
    session.start();
    listening = true;
    renderVoice(true);
    voice.querySelector('[data-action=mic]')?.focus();
  } catch {
    recognition = null;
    notice('เปิดไมค์ไม่ได้ กรุณาพิมพ์ข้อความเพื่อสนทนาต่อ');
  }
}

function download(name, content, type) {
  const link = document.createElement('a');
  const url = URL.createObjectURL(new Blob([content], { type }));
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function downloadCsv() {
  const rows = visibleCalls();
  if (!rows.length) { notice('ไม่มีสายสำหรับดาวน์โหลด'); return; }
  const cell = value => {
    const literal = String(value ?? '');
    const safeValue = /^[=+@\-\t\r]/.test(literal) ? "'" + literal : literal;
    return '"' + safeValue.replaceAll('"', '""') + '"';
  };
  const headings = ['call_id', 'channel', 'caller', 'topic', 'state', 'transferred', 'started_at', 'ended_at', 'duration_seconds', 'outcome'];
  const data = rows.map(call => [call.id, call.channel, call.caller, call.topic, call.state, call.transferred,
    call.startedAt, call.endedAt, duration(call), call.outcome]);
  download('efin-call-log.csv', '\uFEFF' + [headings, ...data].map(row => row.map(cell).join(',')).join('\r\n'), 'text/csv;charset=utf-8');
}

function updateCall(action) {
  const isWeb = action.startsWith('voice-');
  const call = getCall(isWeb ? voiceId : detailId);
  if (!call) return;
  const task = action.split('-')[1];
  let updated;
  let spoken;
  if (task === 'handoff') {
    updated = requestHandoff(call, 'ลูกค้าขอคุยกับพนักงาน');
    if (updated) spoken = call.events.at(-2).text;
  } else if (task === 'accept') {
    updated = acceptHandoff(call);
    spoken = agentGreeting;
  } else {
    updated = endCall(call, task === 'resolve' ? 'agent' : 'customer');
    if (updated && task === 'resolve') spoken = call.events.at(-2).text;
  }
  if (!updated) return;
  put(call);
  if (isWeb) {
    if (listening) recognition?.abort();
    renderVoice(true);
    speak(spoken);
    voice.querySelector('.dialog-actions button, .dialog-actions a')?.focus();
  } else {
    updateDashboard();
    showDetail(call.id, false);
    detail.querySelector('.dialog-actions button')?.focus();
  }
}

document.addEventListener('click', event => {
  const button = event.target.closest('[data-action]');
  if (!button) return;
  const { action, question, id } = button.dataset;
  if (action === 'start') showVoiceStart(question);
  else if (action === 'connect') {
    voiceEnabled = voice.querySelector('#voice-consent').checked;
    voiceId = createCall('web').id;
    renderVoice(true);
    voice.querySelector('input[name=message]')?.focus();
    speak(greeting);
  } else if (action === 'close-voice') closeVoice();
  else if (action === 'mic') microphone();
  else if (action === 'simulate') {
    const call = createCall('pstn');
    updateDashboard();
    showDetail(call.id);
  } else if (action === 'detail') showDetail(id);
  else if (action === 'close-detail') detail.close();
  else if (action === 'csv') downloadCsv();
  else if (action === 'download-call') {
    const call = getCall(detailId);
    if (call) download(call.id + '.json', JSON.stringify(call, null, 2), 'application/json');
  } else if (action.startsWith('voice-') || action.startsWith('call-')) updateCall(action);
});

document.addEventListener('input', event => {
  const field = event.target.dataset.filter;
  if (!field) return;
  search[field] = event.target.value;
  if (field === 'knowledge') document.querySelector('#knowledge-grid').innerHTML = knowledgeMarkup();
  else updateDashboard();
});

document.addEventListener('submit', event => {
  if (!['voice-message', 'phone-message'].includes(event.target.id)) return;
  event.preventDefault();
  postMessage(event.target.id === 'voice-message', String(new FormData(event.target).get('message')));
});

voice.addEventListener('cancel', event => { event.preventDefault(); closeVoice(); });
window.addEventListener('storage', event => {
  if (!event.key?.startsWith(storePrefix)) return;
  updateDashboard();
  if (detail.open && event.key === storePrefix + detailId) showDetail(detailId, false);
  if (voice.open && event.key === storePrefix + voiceId) renderVoice(true);
});

setInterval(() => {
  for (const element of document.querySelectorAll('[data-duration]')) {
    const call = getCall(element.dataset.duration);
    if (call && !call.endedAt) element.textContent = stamp(duration(call));
  }
}, 1000);
