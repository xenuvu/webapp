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
    '<b>Klangatlas · Status</b>',
    '',
    '<b>Website</b> · '+siteStatus,
    '<b>Class code</b> · '+codeStatus,
    '<b>Valid visitor logins</b> · '+visitors.results[0].total,
    '<b>Admins with active sessions</b> · '+(adminStatus||'None')
  ].join('\n');
}

function telegramStatusErrorMatches(result,error) {
  return result.status===400 && (result.description||'').toLowerCase().includes(error);
}

async function retireTelegramStatus(db,token,chatId,topicId) {
  const previous=await db.prepare(
    "SELECT chat_id,topic_id,message_id FROM telegram_status_messages WHERE (chat_id<>? OR topic_id<>?) AND message_id IS NOT NULL AND digest IS NOT 'retired' LIMIT 1"
  ).bind(chatId,topicId).first();
  if (!previous) return;
  const edited=await telegramCall(token,'editMessageText',{
    chat_id:previous.chat_id,message_id:previous.message_id,
    text:'Klangatlas · The status now appears in a separate Telegram channel.',
    reply_markup:{inline_keyboard:[]}
  });
  if (edited.ok || telegramStatusErrorMatches(edited,'message is not modified') || telegramStatusErrorMatches(edited,'message to edit not found')) {
    await db.prepare("UPDATE telegram_status_messages SET digest='retired',last_error=NULL WHERE chat_id=? AND topic_id=? AND message_id=?")
      .bind(previous.chat_id,previous.topic_id,previous.message_id).run();
  } else {
    await db.prepare('UPDATE telegram_status_messages SET last_error=? WHERE chat_id=? AND topic_id=? AND message_id=?')
      .bind(edited.status,previous.chat_id,previous.topic_id,previous.message_id).run();
  }
}

async function deleteSupersededTelegramStatuses(db,token,chatId) {
  const {results}=await db.prepare(
    'SELECT d.message_id FROM telegram_status_deletions d WHERE d.chat_id=? AND NOT EXISTS (SELECT 1 FROM telegram_status_messages s WHERE s.chat_id=d.chat_id AND s.message_id=d.message_id) ORDER BY d.message_id LIMIT 5'
  ).bind(chatId).all();
  for (const {message_id:messageId} of results) {
    const deleted=await telegramCall(token,'deleteMessage',{chat_id:chatId,message_id:messageId});
    if (deleted.ok || telegramStatusErrorMatches(deleted,'message to delete not found')) {
      await db.prepare('DELETE FROM telegram_status_deletions WHERE chat_id=? AND message_id=?').bind(chatId,messageId).run();
    } else {
      await db.prepare('UPDATE telegram_status_deletions SET last_error=? WHERE chat_id=? AND message_id=?')
        .bind(deleted.status,chatId,messageId).run();
      if (deleted.status===429 || deleted.status===0) break;
    }
  }
}

async function publishTelegramStatus(env,now) {
  const token=telegramAdminToken(env);
  const channel=env.TELEGRAM_STATUS_CHAT_ID?.trim();
  const chatId=channel||env.TELEGRAM_CHAT_ID?.trim();
  const topic=channel ? '' : env.TELEGRAM_STATUS_TOPIC_ID?.trim();
  const topicId=Number(topic||0);
  if (!token || !/^-\d+$/.test(chatId||'') || (!channel && !topic) ||
      (topic && (!/^[1-9]\d*$/.test(topic) || !Number.isSafeInteger(topicId)))) return;
  const lease=now+120;
  const state=await env.DB.prepare(
    'INSERT INTO telegram_status_messages (chat_id,topic_id,lease_until) VALUES (?,?,?) ON CONFLICT(chat_id,topic_id) DO UPDATE SET lease_until=excluded.lease_until WHERE lease_until<=? RETURNING message_id,digest,checked_at,commit_key,updated_at'
  ).bind(chatId,topicId,lease,now).first();
  if (!state) return;
  try {
    const text=await telegramStatusText(env,now);
    const digest=await hash(text);
    const sharedChannel=channel && channel===env.TELEGRAM_GITHUB_CHAT_ID?.trim();
    const latestCommit=sharedChannel ? await env.DB.prepare(
      "SELECT event_key FROM telegram_github_sent WHERE event_key LIKE 'commit:%' OR event_key LIKE 'issue:%' OR event_key LIKE 'task:%' OR event_key LIKE 'document:%' ORDER BY rowid DESC LIMIT 1"
    ).first() : null;
    const commitKey=latestCommit?.event_key||state.commit_key;
    const repost=Boolean(latestCommit && commitKey!==state.commit_key);
    if (!repost && state.message_id && state.digest===digest && state.checked_at>now-600 && state.updated_at>now-600) {
      await retireTelegramStatus(env.DB,token,chatId,topicId);
      if (sharedChannel) await deleteSupersededTelegramStatuses(env.DB,token,chatId);
      return;
    }

    // Refresh the displayed timestamp at least every ten minutes; update changed figures immediately.
    const updatedAt=repost || state.digest!==digest || !state.updated_at || state.updated_at<=now-600 ? now : state.updated_at;
    const payload={chat_id:chatId,text:text+'\n\n<i>As of '+telegramTime(updatedAt)+'</i>',parse_mode:'HTML',reply_markup:telegramButton('Open Klangatlas',atlasLink)};
    let messageId=repost?null:state.message_id;
    if (messageId) {
      const edited=await telegramCall(token,'editMessageText',{...payload,message_id:messageId});
      if (!edited.ok && !telegramStatusErrorMatches(edited,'message is not modified')) {
        if (telegramStatusErrorMatches(edited,'message to edit not found')) {
          messageId=null;
        } else {
          await env.DB.prepare('UPDATE telegram_status_messages SET last_error=? WHERE chat_id=? AND topic_id=? AND lease_until=?')
            .bind(edited.status,chatId,topicId,lease).run();
          return;
        }
      }
    }
    if (!messageId) {
      const sent=await telegramCall(token,'sendMessage',{
        ...payload,disable_notification:true,...(topicId?{message_thread_id:topicId}:{})
      });
      if (!sent.ok || !Number.isSafeInteger(sent.value?.message_id)) {
        await env.DB.prepare('UPDATE telegram_status_messages SET last_error=? WHERE chat_id=? AND topic_id=? AND lease_until=?')
          .bind(sent.status??0,chatId,topicId,lease).run();
        return;
      }
      messageId=sent.value.message_id;
    }
    const update=env.DB.prepare('UPDATE telegram_status_messages SET message_id=?,digest=?,checked_at=?,commit_key=?,updated_at=?,last_error=NULL WHERE chat_id=? AND topic_id=? AND lease_until=?')
      .bind(messageId,digest,now,commitKey,updatedAt,chatId,topicId,lease);
    if (repost && state.message_id && state.message_id!==messageId) {
      await env.DB.batch([
        env.DB.prepare('INSERT OR IGNORE INTO telegram_status_deletions (chat_id,message_id) SELECT chat_id,message_id FROM telegram_status_messages WHERE chat_id=? AND topic_id=? AND lease_until=?')
          .bind(chatId,topicId,lease),
        update
      ]);
    } else {
      await update.run();
    }
    await retireTelegramStatus(env.DB,token,chatId,topicId);
    if (sharedChannel) await deleteSupersededTelegramStatuses(env.DB,token,chatId);
  } finally {
    await env.DB.prepare('UPDATE telegram_status_messages SET lease_until=0 WHERE chat_id=? AND topic_id=? AND lease_until=?').bind(chatId,topicId,lease).run();
  }
}
