const atlasLink = 'https://atlas.srjakob.com/';
const githubRepository = 'xenuvu/webapp';
const githubBranches = ['main','telegram-class-code'];

async function telegramCall(token, method, data) {
  try {
    const form = data instanceof FormData;
    const response = await fetch('https://api.telegram.org/bot'+token+'/'+method, {
      method:'POST',
      headers:form ? undefined : {'Content-Type':'application/json'},
      body:form ? data : JSON.stringify(data),
      redirect:'manual',
      signal:AbortSignal.timeout(6000)
    });
    const dataResponse = await response.json().catch(()=>null);
    if (response.ok && dataResponse?.ok===true) return {ok:true, value:dataResponse.result};
    return {
      ok:false, status:dataResponse?.error_code || response.status,
      migrated:!!dataResponse?.parameters?.migrate_to_chat_id,
      description:dataResponse?.description
    };
  } catch {
    return {ok:false, status:0};
  }
}

function telegramButton(text,url) {
  return {inline_keyboard:[[{text,url}]]};
}

function telegramClassText(code, expires, state = 'active', disabledBy = null) {
  const validUntil = new Intl.DateTimeFormat('en-GB', {
    timeZone:'Europe/Berlin', hour:'2-digit', minute:'2-digit', timeZoneName:'short'
  }).format(new Date(expires*1000));
  const title = '<b>Klangatlas · Class access</b>';
  if (state==='active') return title+'\n\n<code>'+code+'</code>\n\n<b>Valid until '+validUntil+'</b>';
  const label = disabledBy ? 'Disabled by '+escapeLegal(disabledBy) : state==='expired' ? 'Expired' : 'Inactive';
  return title+'\n\n<s>'+code+'</s>\n\n<b>'+label+'</b>';
}

async function sendClassTelegram(env, code, row) {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = env.TELEGRAM_CLASS_CHAT_ID?.trim() || env.TELEGRAM_CHAT_ID?.trim();
  const topic = env.TELEGRAM_CLASS_TOPIC_ID?.trim();
  if (!token || !chatId) return 'Telegram-Token oder Gruppen-ID fehlt.';
  if (!/^\d+:[A-Za-z0-9_-]+$/.test(token)) return 'Das Telegram-Bot-Token hat ein ungültiges Format.';
  if (!/^-\d+$/.test(chatId)) return 'Die Telegram-Gruppen-ID muss eine negative Zahl sein.';
  const topicId = Number(topic);
  if (topic && (!/^[1-9]\d*$/.test(topic) || !Number.isSafeInteger(topicId))) {
    return 'Die Telegram-Themen-ID für Klassen-Codes ist ungültig.';
  }
  const result = await telegramCall(token,'sendMessage',{
    chat_id:chatId, text:telegramClassText(code,row.expires), parse_mode:'HTML',
    ...(topicId>1 ? {message_thread_id:topicId} : {}),
    reply_markup:telegramButton('Open Klangatlas',atlasLink)
  });
  if (result.ok && Number.isSafeInteger(result.value?.message_id)) {
    try {
      await env.DB.prepare('INSERT OR IGNORE INTO class_telegram_messages (chat_id,message_id,session_token,sealed_code,expires,topic_id) VALUES (?,?,?,?,?,?)')
        .bind(chatId,result.value.message_id,row.session_token,row.sealed_code,row.expires,topicId||0).run();
    } catch {
      console.warn('Telegram message expiry could not be recorded.');
    }
    return '';
  }
  if (result.migrated) return 'Die Gruppe wurde umgewandelt. Hinterlege ihre aktuelle Gruppen-ID.';
  switch (result.status) {
    case 0: return 'Telegram ist vom Worker aus gerade nicht erreichbar.';
    case 400: return 'Telegram lehnt die Gruppe ab. Prüfe die Gruppen-ID und ob der Bot Mitglied ist.';
    case 401:
    case 404: return 'Telegram akzeptiert das Bot-Token nicht. Prüfe es bei BotFather.';
    case 403: return 'Der Bot darf in der Telegram-Gruppe keine Nachrichten senden.';
    case 429: return 'Telegram hat den Versand begrenzt. Versuche es später erneut.';
    default: return 'Telegram konnte den Versand gerade nicht bestätigen.';
  }
}

async function syncClassTelegramPin(env,now) {
  const token=telegramAdminToken(env);
  const chatId=env.TELEGRAM_CLASS_CHAT_ID?.trim() || env.TELEGRAM_CHAT_ID?.trim();
  const topic=env.TELEGRAM_CLASS_TOPIC_ID?.trim();
  const topicId=Number(topic);
  if (!token || !/^-\d+$/.test(chatId||'') || !/^[1-9]\d*$/.test(topic||'') || !Number.isSafeInteger(topicId)) return;
  const lease=now+120;
  const state=await env.DB.prepare(
    'INSERT INTO class_telegram_pins (chat_id,topic_id,lease_until) VALUES (?,?,?) ON CONFLICT(chat_id,topic_id) DO UPDATE SET lease_until=excluded.lease_until WHERE lease_until<=? RETURNING pinned_message_id,pending_unpin_id'
  ).bind(chatId,topicId,lease,now).first();
  if (!state) return;
  try {
    const saveError=(status)=>env.DB.prepare('UPDATE class_telegram_pins SET last_error=? WHERE chat_id=? AND topic_id=? AND lease_until=?')
      .bind(status,chatId,topicId,lease).run();
    const unpin=async (messageId)=>{
      const removed=await telegramCall(token,'unpinChatMessage',{chat_id:chatId,message_id:messageId});
      const description=(removed.description||'').toLowerCase();
      if (!removed.ok && !(removed.status===400 && /message to unpin not found|message is not pinned/.test(description))) {
        await saveError(removed.status);
        return false;
      }
      await env.DB.prepare('UPDATE class_telegram_pins SET pending_unpin_id=NULL,last_error=NULL WHERE chat_id=? AND topic_id=? AND lease_until=?')
        .bind(chatId,topicId,lease).run();
      return true;
    };
    if (state.pending_unpin_id && !await unpin(state.pending_unpin_id)) return;
    const desired=await env.DB.prepare(
      'SELECT m.message_id FROM class_telegram_messages m JOIN class_access c ON c.id=1 AND c.session_token=m.session_token WHERE m.chat_id=? AND m.topic_id=? AND m.expires>? AND c.expires>? AND c.sent=1 AND c.attempts<100 ORDER BY m.message_id LIMIT 1'
    ).bind(chatId,topicId,now,now).first();
    if (!desired || desired.message_id===state.pinned_message_id) return;
    const pinned=await telegramCall(token,'pinChatMessage',{
      chat_id:chatId,message_id:desired.message_id,disable_notification:true
    });
    if (!pinned.ok) {
      let status=pinned.status;
      if (status===400) {
        const description=(pinned.description||'').toLowerCase();
        if (/chat_admin_required|not enough rights|need administrator rights/.test(description)) {
          status=403;
        } else {
          const bot=await telegramCall(token,'getMe',{});
          if (bot.ok && Number.isSafeInteger(bot.value?.id)) {
            const member=await telegramCall(token,'getChatMember',{chat_id:chatId,user_id:bot.value.id});
            if (member.ok && member.value?.status!=='creator' && member.value?.can_pin_messages!==true) status=403;
          }
        }
      }
      await saveError(status);
      return;
    }
    await env.DB.prepare('UPDATE class_telegram_pins SET pending_unpin_id=pinned_message_id,pinned_message_id=?,last_error=NULL WHERE chat_id=? AND topic_id=? AND lease_until=?')
      .bind(desired.message_id,chatId,topicId,lease).run();
    if (state.pinned_message_id) await unpin(state.pinned_message_id);
  } finally {
    await env.DB.prepare('UPDATE class_telegram_pins SET lease_until=0 WHERE chat_id=? AND topic_id=? AND lease_until=?')
      .bind(chatId,topicId,lease).run();
  }
}

async function markInactiveTelegramCodes(env,now) {
  await env.DB.prepare('DELETE FROM class_telegram_messages WHERE expires <= ?').bind(now-86400).run();
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  if (!/^\d+:[A-Za-z0-9_-]+$/.test(token||'')) return;
  const {results} = await env.DB.prepare(
    'SELECT m.* FROM class_telegram_messages m LEFT JOIN class_access c ON c.id=1 AND c.session_token=m.session_token WHERE m.expires<=? OR c.id IS NULL OR c.attempts>=100 ORDER BY m.expires LIMIT 12'
  ).bind(now).all();
  for (const row of results) {
    let code;
    try { code = await openClassCode(env,row); } catch { code = 'Code unavailable'; }
    const result = await telegramCall(token,'editMessageText',{
      chat_id:row.chat_id, message_id:row.message_id, parse_mode:'HTML',
      text:telegramClassText(code,row.expires,row.expires<=now?'expired':'inactive',row.disabled_by),
      reply_markup:{inline_keyboard:[]}
    });
    if (result.ok || [400,403].includes(result.status)) {
      await env.DB.prepare('DELETE FROM class_telegram_messages WHERE chat_id=? AND message_id=?')
        .bind(row.chat_id,row.message_id).run();
    }
    if (result.status===429 || result.status===0) break;
  }
}

async function githubEvents(readToken, branch, page, ref = branch) {
  const path = branch
    ? 'commits?sha='+encodeURIComponent(ref)+'&per_page=50&page='+page
    : 'issues/comments?sort=created&direction=desc&per_page=50&page='+page;
  const headers = {Accept:'application/vnd.github+json','User-Agent':'Klangatlas-Worker','X-GitHub-Api-Version':'2022-11-28'};
  if (readToken) headers.Authorization = 'Bearer '+readToken;
  const response = await fetch('https://api.github.com/repos/'+githubRepository+'/'+path,{
    headers,
    redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(6000)
  });
  if (!response.ok) throw new Error('GitHub HTTP '+response.status);
  return await response.json();
}

function githubNotification(event, branch) {
  const root = 'https://github.com/'+githubRepository;
  if (branch) {
    if (!/^[a-f0-9]{40}$/.test(event.sha||'')) return null;
    const title = (event.commit?.message?.split('\n')[0]?.trim() || 'Repository update').slice(0,200);
    return {
      key:'commit:'+event.sha,
      caption:'<b>Klangatlas · GitHub update</b>\n\n'+escapeLegal(title)+'\n\n<code>'+event.sha.slice(0,7)+'</code> on '+escapeLegal(branch),
      label:'View commit on GitHub',
      url:root+'/commit/'+event.sha
    };
  }
  const number = /^https:\/\/api\.github\.com\/repos\/xenuvu\/webapp\/issues\/(\d+)$/.exec(event.issue_url||'')?.[1];
  if (!number || !Number.isSafeInteger(event.id) || event.id<=0) return null;
  const author = String(event.user?.login || 'GitHub user').slice(0,80);
  const excerpt = String(event.body || '').replace(/\s+/g,' ').trim().slice(0,240);
  return {
    key:'comment:'+event.id,
    caption:'<b>Klangatlas · New GitHub comment</b>\n\n<b>Issue #'+number+'</b> · '+escapeLegal(author)+(excerpt?'\n\n'+escapeLegal(excerpt):''),
    label:'View comment on GitHub',
    url:root+'/issues/'+number+'#issuecomment-'+event.id
  };
}

async function postGitHubActivity(token,destination,notification) {
  const {caption,label,url} = notification;
  const markup = telegramButton(label,url);
  const image = Uint8Array.from(atob(githubMark), c=>c.charCodeAt(0));
  const form = new FormData();
  for (const [field,value] of Object.entries(destination)) form.set(field,String(value));
  form.set('caption',caption);
  form.set('parse_mode','HTML');
  form.set('reply_markup',JSON.stringify(markup));
  form.set('photo',new Blob([image],{type:'image/png'}),'github-mark.png');
  const result = await telegramCall(token,'sendPhoto',form);
  if (result.ok) return;
  if (result.status!==400) throw new Error('Telegram photo HTTP '+result.status);
  const fallback = await telegramCall(token,'sendMessage',{
    ...destination,text:caption,parse_mode:'HTML',reply_markup:markup
  });
  if (!fallback.ok) throw new Error('Telegram message HTTP '+fallback.status);
}

async function publishGitHubStream(env,now,token,destination,branch) {
  const stream=branch || 'issue-comments';
  const eventId = event=>branch ? event.sha : String(event.id);
  const readToken = env.GITHUB_READ_TOKEN?.trim();
  const firstPage=await githubEvents(readToken,branch,1);
  if (!Array.isArray(firstPage)) throw new Error('Unexpected GitHub response');
  const head=firstPage.length ? eventId(firstPage[0]) : '';
  if (head && !(branch ? /^[a-f0-9]{40}$/ : /^[1-9]\d*$/).test(head)) return;
  await env.DB.prepare('INSERT OR IGNORE INTO telegram_github_streams (stream,cursor) VALUES (?,?)').bind(stream,head).run();
  if (!head) return;
  const state=await env.DB.prepare('UPDATE telegram_github_streams SET lease_until=? WHERE stream=? AND lease_until<=? AND cursor<>? RETURNING cursor')
    .bind(now+240,stream,now,head).first();
  if (!state) return;
  try {
    const isPrevious=event=>branch ? eventId(event)===state.cursor : Number(event.id)<=Number(state.cursor);
    const events=firstPage.slice();
    let reachedEnd=firstPage.length<50;
    for (let page=2;page<=4 && !reachedEnd && !events.some(isPrevious);page++) {
      const next=await githubEvents(readToken,branch,page,head);
      if (!Array.isArray(next)) break;
      reachedEnd=next.length<50;
      events.push(...next);
    }
    const previous=events.findIndex(isPrevious);
    if (previous<0 && (branch || !reachedEnd)) throw new Error('GitHub cursor outside feed');
    for (const event of events.slice(0,previous<0 ? events.length : previous).reverse().slice(0,10)) {
      const notification=githubNotification(event,branch);
      if (!notification) break;
      const delivered=await env.DB.prepare('SELECT 1 FROM telegram_github_sent WHERE event_key=?').bind(notification.key).first();
      if (!delivered) await postGitHubActivity(token,destination,notification);
      await env.DB.batch([
        env.DB.prepare('INSERT OR IGNORE INTO telegram_github_sent (event_key,sent_at) VALUES (?,?)').bind(notification.key,now),
        env.DB.prepare('UPDATE telegram_github_streams SET cursor=?,last_error=NULL WHERE stream=?').bind(eventId(event),stream)
      ]);
      if (!delivered && branch && env.TELEGRAM_STATUS_CHAT_ID?.trim()===destination.chat_id &&
        env.TELEGRAM_GITHUB_CHAT_ID?.trim()===destination.chat_id) {
        await publishTelegramStatus(env,now).catch(()=>console.warn('Telegram status check after a commit failed.'));
      }
    }
  } finally {
    await env.DB.prepare('UPDATE telegram_github_streams SET lease_until=0 WHERE stream=?').bind(stream).run();
  }
}


function githubCheckedTasks(body) {
  const checked=[], counts=new Map();
  let fence=null;
  for (const line of String(body||'').split(/\r?\n/)) {
    const marker=/^\s*(\x60{3,}|~{3,})/.exec(line)?.[1];
    if (marker) {
      if (!fence) fence=marker;
      else if (marker[0]===fence[0] && marker.length>=fence.length) fence=null;
      continue;
    }
    if (fence) continue;
    const task=/^\s*(?:[-*+]|\d+[.)])\s+\[([ xX])\]\s+(.+?)\s*$/.exec(line);
    if (!task) continue;
    const label=task[2].replace(/\s+/g,' ').slice(0,240);
    const ordinal=(counts.get(label)||0)+1;
    counts.set(label,ordinal);
    if (task[1].toLowerCase()==='x') checked.push({key:JSON.stringify([label,ordinal]),label});
  }
  return checked;
}

async function githubIssueNotifications(env,now,token,destination) {
  const stream='issues-list';
  await env.DB.prepare("INSERT OR IGNORE INTO telegram_github_streams (stream,cursor) VALUES (?,'')").bind(stream).run();
  const lease=now+240;
  const state=await env.DB.prepare('UPDATE telegram_github_streams SET lease_until=? WHERE stream=? AND lease_until<=? RETURNING cursor').bind(lease,stream,now).first();
  if (!state) return;
  try {
    const headers={Accept:'application/vnd.github+json','User-Agent':'Klangatlas-Worker','X-GitHub-Api-Version':'2022-11-28'};
    if (env.GITHUB_READ_TOKEN?.trim()) headers.Authorization='Bearer '+env.GITHUB_READ_TOKEN.trim();
    const root='https://github.com/'+githubRepository;
    const issues=[];
    for (let page=1;page<=10;page++) {
      const response=await fetch('https://api.github.com/repos/'+githubRepository+'/issues?state=all&sort=updated&direction=desc&per_page=100&page='+page,{headers,redirect:'manual',cache:'no-store',signal:AbortSignal.timeout(6000)});
      if (!response.ok) throw new Error('GitHub HTTP '+response.status);
      const data=await response.json();
      if (!Array.isArray(data)) throw new Error('Unexpected GitHub response');
      issues.push(...data.filter(issue=>!issue.pull_request && Number.isSafeInteger(issue.number) && issue.number>0));
      if (data.length<100) break;
    }
    const deliver=async notification=>{
      const seen=await env.DB.prepare('SELECT 1 FROM telegram_github_sent WHERE event_key=?').bind(notification.key).first();
      if (!seen) {
        await postGitHubActivity(token,destination,notification);
        await env.DB.prepare('INSERT OR IGNORE INTO telegram_github_sent (event_key,sent_at) VALUES (?,?)').bind(notification.key,now).run();
      }
    };
    issues.sort((a,b)=>a.number-b.number);
    for (const issue of issues) {
      const issueStream='issue-state:'+issue.number;
      const previous=await env.DB.prepare('SELECT cursor FROM telegram_github_streams WHERE stream=?').bind(issueStream).first();
      const checked=githubCheckedTasks(issue.body);
      const keys=checked.map(task=>task.key);
      const title=escapeLegal(String(issue.title||'Untitled issue').slice(0,180));
      const url=root+'/issues/'+issue.number;
      if (!previous) {
        // Existing issues form the initial baseline; #5 is explicitly requested for delivery.
        if (state.cursor || issue.number>=5) await deliver({
          key:'issue:'+issue.number,caption:'<b>Klangatlas · New GitHub issue</b>\n\n<b>#'+issue.number+' · '+title+'</b>',label:'View issue on GitHub',url
        });
      } else {
        const old=new Set(JSON.parse(previous.cursor));
        for (const task of checked.filter(item=>!old.has(item.key))) {
          await deliver({
            key:'task:'+issue.number+':'+await hash(String(issue.updated_at||'')+':'+task.key),
            caption:'<b>Klangatlas · Checklist completed</b>\n\n<b>#'+issue.number+' · '+title+'</b>\n\n'+escapeLegal(task.label),
            label:'View issue on GitHub',url
          });
        }
      }
      await env.DB.prepare('INSERT INTO telegram_github_streams (stream,cursor) VALUES (?,?) ON CONFLICT(stream) DO UPDATE SET cursor=excluded.cursor').bind(issueStream,JSON.stringify(keys)).run();
    }
    await env.DB.prepare("UPDATE telegram_github_streams SET cursor='initialized',last_error=NULL WHERE stream=? AND lease_until=?").bind(stream,lease).run();
  } finally {
    await env.DB.prepare('UPDATE telegram_github_streams SET lease_until=0 WHERE stream=? AND lease_until=?').bind(stream,lease).run();
  }
}

async function deliverQueuedCommunityDocument(env,now,token,destination) {
  // The trusted operator queues an approved document in D1; no public upload endpoint.
  const stream='community-document:issue-5';
  const lease=now+240;
  const queued=await env.DB.prepare("UPDATE telegram_github_streams SET lease_until=? WHERE stream=? AND cursor<>'' AND lease_until<=? RETURNING cursor")
    .bind(lease,stream,now).first();
  if (!queued) return;
  try {
    const pdf=Uint8Array.from(atob(queued.cursor),c=>c.charCodeAt(0));
    if (pdf.length>250000 || new TextDecoder().decode(pdf.slice(0,5))!=='%PDF-') throw new Error('Invalid queued PDF');
    const form=new FormData();
    for (const [field,value] of Object.entries(destination)) form.set(field,String(value));
    form.set('caption','Klangatlas · Impressum und Datenschutz (Issue #5)');
    form.set('document',new Blob([pdf],{type:'application/pdf'}),'Klangatlas_Impressum_Datenschutz.pdf');
    const result=await telegramCall(token,'sendDocument',form);
    if (!result.ok) throw new Error('Telegram document HTTP '+result.status);
    await env.DB.batch([
      env.DB.prepare('INSERT OR IGNORE INTO telegram_github_sent (event_key,sent_at) VALUES (?,?)').bind('document:issue-5',now),
      env.DB.prepare("UPDATE telegram_github_streams SET cursor='',last_error=NULL WHERE stream=? AND lease_until=?").bind(stream,lease)
    ]);
  } finally {
    await env.DB.prepare('UPDATE telegram_github_streams SET lease_until=0 WHERE stream=? AND lease_until=?').bind(stream,lease).run();
  }
}

async function publishGitHubActivity(env,now) {
  const token=env.TELEGRAM_BOT_TOKEN?.trim();
  const channel=env.TELEGRAM_GITHUB_CHAT_ID?.trim();
  const chatId=channel||env.TELEGRAM_CHAT_ID?.trim();
  if (!/^\d+:[A-Za-z0-9_-]+$/.test(token||'') || !/^-\d+$/.test(chatId||'')) return;
  const topic=channel ? '' : env.TELEGRAM_GITHUB_TOPIC_ID?.trim();
  const destination={chat_id:chatId};
  if (topic) {
    const topicId=Number(topic);
    if (!/^[1-9]\d*$/.test(topic) || !Number.isSafeInteger(topicId)) {
      await env.DB.prepare("UPDATE telegram_github_streams SET last_error='Invalid Telegram GitHub topic ID'").run();
      return;
    }
    destination.message_thread_id=topicId;
  }
  for (const branch of [...githubBranches,null]) {
    try { await publishGitHubStream(env,now,token,destination,branch); }
    catch (error) {
      const message = /^(?:(?:GitHub|Telegram (?:photo|message)) HTTP \d{1,3}|Unexpected GitHub response|GitHub cursor outside feed)$/.test(error?.message)
        ? error.message
        : 'Scheduled activity check failed';
      await env.DB.prepare('UPDATE telegram_github_streams SET last_error=? WHERE stream=?')
        .bind(message,branch || 'issue-comments').run();
    }
  }
  try { await githubIssueNotifications(env,now,token,destination); }
  catch { await env.DB.prepare("UPDATE telegram_github_streams SET last_error='Issue activity check failed' WHERE stream='issues-list'").run(); }
  try { await deliverQueuedCommunityDocument(env,now,token,destination); }
  catch { await env.DB.prepare("UPDATE telegram_github_streams SET last_error='Document delivery failed' WHERE stream='community-document:issue-5'").run(); }
  await env.DB.prepare('DELETE FROM telegram_github_sent WHERE sent_at<?').bind(now-30*86400).run();
}
