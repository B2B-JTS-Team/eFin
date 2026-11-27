export const states = {
  bot: 'บอตกำลังคุย',
  queue: 'รอพนักงาน',
  agent: 'พนักงานกำลังคุย',
  done: 'จบการสนทนา',
  ended: 'ลูกค้าวางสาย'
};
export const channels = { web: 'โทรผ่านเว็บ', pstn: 'โทรเข้าเบอร์' };
export const actors = { system: 'ระบบ', bot: 'efin Voicebot', customer: 'ลูกค้า', agent: 'พนักงาน' };
export const greeting = 'สวัสดีค่ะ นี่คือ efin Voice Support วันนี้ให้ช่วยเรื่องบัญชี แพ็กเกจ หรือการใช้งานเครื่องมือของ efin คะ';
export const handoff = 'ขอส่งต่อให้พนักงานดูแลต่อค่ะ พนักงานจะเห็นบทสนทนาที่คุยกันแล้ว';
export const agentGreeting = 'สวัสดีค่ะ ฉันได้รับรายละเอียดที่คุยกับบอตแล้ว จะรับเรื่องและช่วยตรวจสอบต่อให้นะคะ';
export const pstn = '02 023 8800';
export const phoneLink = 'tel:+6620238800';

export function redact(value) {
  return value
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, '[ปิดบังอีเมล]')
    .replace(/[0-9๐-๙](?:[ -]?[0-9๐-๙]){5,}/gu, '[ปิดบังตัวเลข]')
    .replace(/((?:รหัสผ่าน|password|รหัส\s*otp|otp)\s*(?:คือ|เป็น|=|:)\s*)[^\s]+/giu, '$1[ปิดบังรหัส]');
}

export function append(call, type, actor, text, at = new Date(), meta = {}) {
  const timestamp = Math.max(+at, Date.parse(call.events.at(-1)?.at) || 0);
  call.events.push({ seq: call.events.length + 1, type, actor, text, at: new Date(timestamp).toISOString(), ...meta });
}

export function newCall({ id, channel, caller, started = new Date(), demo = true }) {
  const call = { id, channel, caller, demo, startedAt: started.toISOString(), state: 'bot',
    outcome: null, endedAt: null, topic: 'สอบถามการใช้งาน', transferred: false, events: [] };
  append(call, 'call.started', 'system', channel === 'web' ? 'เชื่อมต่อสายผ่านเว็บแล้ว' : 'สายโทรเข้าจากเครือข่ายโทรศัพท์ (จำลอง)', started);
  append(call, 'transcript.final', 'bot', greeting, started);
  return call;
}

export function requestHandoff(call, reason, at = new Date()) {
  if (call.state !== 'bot') return false;
  append(call, 'transcript.final', 'bot', handoff, at);
  append(call, 'handoff.requested', 'system', 'เข้าคิวพนักงาน · ' + reason, at);
  call.transferred = true;
  call.state = 'queue';
  return true;
}

export function acceptHandoff(call, at = new Date()) {
  if (call.state !== 'queue') return false;
  append(call, 'handoff.accepted', 'system', 'พนักงานรับสายพร้อมบทสนทนาก่อนหน้า', at);
  append(call, 'transcript.final', 'agent', agentGreeting, at);
  call.state = 'agent';
  return true;
}

export function endCall(call, actor, at = new Date()) {
  if (call.endedAt) return false;
  const owner = call.state;
  const resolved = actor !== 'customer';
  call.outcome = resolved ? (owner === 'agent' ? 'agent_resolved' : 'bot_resolved') :
    (owner === 'queue' ? 'abandoned' : 'caller_ended');
  call.state = resolved ? 'done' : 'ended';
  if (resolved) append(call, 'transcript.final', owner, 'ขอบคุณที่ติดต่อ efin ค่ะ', at);
  append(call, 'call.ended', 'system', resolved ? 'สิ้นสุดการสนทนา' : 'ลูกค้าวางสาย', at);
  call.endedAt = call.events.at(-1).at;
  return true;
}

export function findIntent(knowledge, value) {
  const query = value.normalize('NFKC').toLowerCase().replace(/\s+/g, '');
  let best = null;
  let score = 0;
  for (const record of knowledge) {
    const normalized = record.keywords.map(keyword => keyword.toLowerCase().replace(/\s+/g, ''));
    const candidates = normalized.filter(keyword => query.includes(keyword));
    if (!candidates.length) continue;
    const rank = Math.max(...candidates.map(keyword => Array.from(keyword).length)) + (record.action === 'handoff' ? 24 : 0);
    if (rank > score) { score = rank; best = record; }
  }
  return best;
}

export function handleMessage(call, value, knowledge, at = new Date()) {
  if (!['bot', 'agent'].includes(call.state)) return '';
  const safeText = redact(value.trim().slice(0, 500));
  if (!safeText) return '';
  append(call, 'transcript.final', 'customer', safeText, at);
  if (call.state === 'agent') {
    const reply = 'รับรายละเอียดเพิ่มเติมแล้วค่ะ พนักงานจะตรวจสอบจากข้อมูลที่คุยกันในสายนี้ต่อ';
    append(call, 'transcript.final', 'agent', reply, at);
    return reply;
  }
  if (/^(?:ขอบคุณ(?:ครับ|ค่ะ|คะ)?(?:ได้เลย|เรียบร้อย)?|โอเค(?:ครับ|ค่ะ)?|จบสาย|เรียบร้อยแล้ว)[\s.!]*$/i.test(safeText)) {
    endCall(call, 'bot', at);
    return call.events.at(-2).text;
  }
  const record = findIntent(knowledge, safeText);
  if (!record || record.action === 'handoff') {
    if (record && record.intent !== 'staff') call.topic = record.title;
    if (record && record.intent !== 'staff') {
      append(call, 'transcript.final', 'bot', record.answer, at, { source: record.source_url, knowledgeId: record.id });
    }
    requestHandoff(call, record ? record.title : 'บอตไม่พบคำตอบที่ตรงกับคำถาม', at);
    return record && record.intent !== 'staff' ? record.answer : handoff;
  }
  call.topic = record.title;
  append(call, 'transcript.final', 'bot', record.answer, at, { source: record.source_url, knowledgeId: record.id });
  return record.answer;
}

export function duration(call) {
  return Math.max(0, Math.floor(((call.endedAt ? Date.parse(call.endedAt) : Date.now()) - Date.parse(call.startedAt)) / 1000));
}

export function seedCalls(knowledge, now = new Date()) {
  const definitions = [
    ['1048', 'pstn', '08• ••• 4721', 'จ่ายแล้วแต่แพ็กเกจไม่ขึ้น', 'agent', 8],
    ['1047', 'web', 'ผู้ใช้เว็บ', 'Starter ราคาเท่าไหร่', 'done', 21],
    ['1046', 'pstn', '09• ••• 8340', 'ไม่ได้รับ OTP ค่ะ', 'queue', 33],
    ['1045', 'web', 'ผู้ใช้เว็บ', 'efinAI ใช้ทำอะไรบ้าง', 'done', 45],
    ['1044', 'pstn', '06• ••• 9125', 'เครดิตถูกหักผิดครับ', 'done', 67],
    ['1043', 'web', 'ผู้ใช้เว็บ', 'เปิดกราฟตรงไหน', 'done', 84],
    ['1042', 'pstn', '08• ••• 5062', 'ขอคุยกับพนักงานค่ะ', 'ended', 110],
    ['1041', 'web', 'ผู้ใช้เว็บ', 'ใช้ efin Scan ยังไง', 'done', 150]
  ];
  return definitions.map(([code, channel, caller, question, state, minutes]) => {
    const started = new Date(+now - minutes * 60000);
    const time = seconds => new Date(+started + seconds * 1000);
    const call = newCall({ id: 'EF-' + code, channel, caller, started });
    handleMessage(call, question, knowledge, time(17));
    if (state === 'agent' || (state === 'done' && call.transferred)) {
      acceptHandoff(call, time(35));
      handleMessage(call, 'ขอบคุณที่ช่วยรับเรื่องค่ะ', knowledge, time(58));
    }
    if (state === 'done') endCall(call, call.state === 'agent' ? 'agent' : 'bot', time(63 + (Number(code) % 4) * 17));
    if (state === 'ended') endCall(call, 'customer', time(43));
    return call;
  });
}
