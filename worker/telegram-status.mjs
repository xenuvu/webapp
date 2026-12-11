async function telegramStatusText(env,now) {
  const [code,admins,visitors]=await env.DB.batch([
    env.DB.prepare("SELECT expires,sent,attempts FROM class_access WHERE id=1 AND code_hash LIKE 'v2:%'"),
    env.DB.prepare(
      'SELECT DISTINCT a.alias FROM atlas_admin_sessions_v2 a WHERE a.revoked=0 AND a.expires>? AND ((a.alias=\'admin\' AND ?=1) OR EXISTS (SELECT 1 FROM atlas_admin_users u WHERE u.alias=a.alias)) ORDER BY a.alias'
    ).bind(now,env.ATLAS_ADMIN_EMAIL?.trim()?1:0),
    env.DB.prepare(
      "SELECT count(*) AS total FROM atlas_logins l LEFT JOIN class_access c ON c.id=1 WHERE l.revoked=0 AND l.expires>? AND (l.code_generation='owner-atlas' OR l.code_generation=c.session_token)"
    ).bind(now)
  ]);
  const pause=await atlasPause(env.DB,now);
  const row=code.results[0];
  let codeStatus='Not requested';
  if (row) {
    if (row.expires<=now) codeStatus='Expired';
    else if (!row.sent) codeStatus='Requested · sending';
    else if (row.attempts>=100) codeStatus='Locked';
    else codeStatus='Active until '+telegramTime(row.expires);
  }
  const aliases=admins.results.map(admin=>escapeLegal(admin.alias));
  const shown=aliases.slice(0,20).join(', ');
  const adminStatus=shown+(aliases.length>20?' and '+(aliases.length-20)+' more':'');
  const siteStatus=pause.manual ? 'Paused' : pause.until ? 'Paused until '+telegramTime(pause.until) : 'Online';
  return [
    '<b>Klangatlas · Live status</b>',
    '',
    '<b>Website</b> · '+siteStatus,
    '<b>Class code</b> · '+codeStatus,
    '<b>Valid visitor logins</b> · '+visitors.results[0].total,
    '<b>Admins with active sessions</b> · '+(adminStatus||'None')
  ].join('\n');
}

async function publishTelegramStatus(env,now) {
  const token=telegramAdminToken(env);
  const chatId=env.TELEGRAM_CHAT_ID?.trim();
  const topic=env.TELEGRAM_STATUS_TOPIC_ID?.trim();
  const topicId=Number(topic);
  if (!token || !/^-\d+$/.test(chatId||'') || !/^[1-9]\d*$/.test(topic||'') || !Number.isSafeInteger(topicId)) return;
  const lease=now+120;
  const state=await env.DB.prepare(
    'INSERT INTO telegram_status_messages (chat_id,topic_id,lease_until) VALUES (?,?,?) ON CONFLICT(chat_id,topic_id) DO UPDATE SET lease_until=excluded.lease_until WHERE lease_until<=? RETURNING message_id,digest,checked_at'
  ).bind(chatId,topicId,lease,now).first();
  if (!state) return;
  try {
    const text=await telegramStatusText(env,now);
    const digest=await hash(text);
    if (state.message_id && state.digest===digest && state.checked_at>now-900) return;

    const payload={chat_id:chatId,text,parse_mode:'HTML',reply_markup:telegramButton('Open Klangatlas',atlasLink)};
    let messageId=state.message_id;
    if (messageId) {
      const edited=await telegramCall(token,'editMessageText',{...payload,message_id:messageId});
      const description=(edited.description||'').toLowerCase();
      if (!edited.ok && !(edited.status===400 && description.includes('message is not modified'))) {
        if (edited.status===400 && description.includes('message to edit not found')) {
          messageId=null;
        } else {
          await env.DB.prepare('UPDATE telegram_status_messages SET last_error=? WHERE chat_id=? AND topic_id=? AND lease_until=?')
            .bind(edited.status,chatId,topicId,lease).run();
          return;
        }
      }
    }
    if (!messageId) {
      const sent=await telegramCall(token,'sendMessage',{...payload,message_thread_id:topicId,disable_notification:true});
      if (!sent.ok || !Number.isSafeInteger(sent.value?.message_id)) {
        await env.DB.prepare('UPDATE telegram_status_messages SET last_error=? WHERE chat_id=? AND topic_id=? AND lease_until=?')
          .bind(sent.status??0,chatId,topicId,lease).run();
        return;
      }
      messageId=sent.value.message_id;
    }
    await env.DB.prepare('UPDATE telegram_status_messages SET message_id=?,digest=?,checked_at=?,last_error=NULL WHERE chat_id=? AND topic_id=? AND lease_until=?')
      .bind(messageId,digest,now,chatId,topicId,lease).run();
  } finally {
    await env.DB.prepare('UPDATE telegram_status_messages SET lease_until=0 WHERE chat_id=? AND topic_id=? AND lease_until=?').bind(chatId,topicId,lease).run();
  }
}
