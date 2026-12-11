const atlasLink = 'https://atlas.srjakob.com/';
const githubRepository = 'xenuvu/webapp';
const githubBranch = 'main';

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

function telegramClassText(code, expires, state = 'active') {
  const validUntil = new Intl.DateTimeFormat('en-GB', {
    timeZone:'Europe/Berlin', hour:'2-digit', minute:'2-digit', timeZoneName:'short'
  }).format(new Date(expires*1000));
  const title = '<b>Klangatlas · Class access</b>';
  if (state==='active') return title+'\n\n<code>'+code+'</code>\n\n<b>Valid until '+validUntil+'</b>';
  const label = state==='expired' ? 'Expired' : 'Inactive';
  return title+'\n\n<s>'+code+'</s>\n\n<b>'+label+'</b>';
}

async function sendClassTelegram(env, code, row) {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = env.TELEGRAM_CHAT_ID?.trim();
  if (!token || !chatId) return 'Telegram-Token oder Gruppen-ID fehlt.';
  if (!/^\d+:[A-Za-z0-9_-]+$/.test(token)) return 'Das Telegram-Bot-Token hat ein ungültiges Format.';
  if (!/^-\d+$/.test(chatId)) return 'Die Telegram-Gruppen-ID muss eine negative Zahl sein.';
  const result = await telegramCall(token,'sendMessage',{
    chat_id:chatId, text:telegramClassText(code,row.expires), parse_mode:'HTML',
    reply_markup:telegramButton('Open Klangatlas',atlasLink)
  });
  if (result.ok && Number.isSafeInteger(result.value?.message_id)) {
    try {
      await env.DB.prepare('INSERT OR IGNORE INTO class_telegram_messages (chat_id,message_id,session_token,sealed_code,expires) VALUES (?,?,?,?,?)')
        .bind(chatId,result.value.message_id,row.session_token,row.sealed_code,row.expires).run();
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
      text:telegramClassText(code,row.expires,row.expires<=now?'expired':'inactive'),
      reply_markup:{inline_keyboard:[]}
    });
    if (result.ok || [400,403].includes(result.status)) {
      await env.DB.prepare('DELETE FROM class_telegram_messages WHERE chat_id=? AND message_id=?')
        .bind(row.chat_id,row.message_id).run();
    }
    if (result.status===429 || result.status===0) break;
  }
}

async function githubCommitPage(page) {
  const url = 'https://api.github.com/repos/'+githubRepository+'/commits?sha='+githubBranch+'&per_page=50&page='+page;
  const response = await fetch(url,{
    headers:{Accept:'application/vnd.github+json','User-Agent':'Klangatlas-Worker','X-GitHub-Api-Version':'2022-11-28'},
    redirect:'manual',signal:AbortSignal.timeout(6000)
  });
  if (!response.ok) throw new Error('GitHub commit feed unavailable.');
  return await response.json();
}

async function postGitHubCommit(token,chatId,commit) {
  const title = (commit.commit?.message?.split('\n')[0]?.trim() || 'Repository update').slice(0,200);
  const caption = '<b>Klangatlas · GitHub update</b>\n\n'+escapeLegal(title)+'\n\n<code>'+commit.sha.slice(0,7)+'</code> on main';
  const markup = telegramButton('View commit on GitHub','https://github.com/'+githubRepository+'/commit/'+commit.sha);
  const image = Uint8Array.from(atob(githubMark), c=>c.charCodeAt(0));
  const form = new FormData();
  form.set('chat_id',chatId);
  form.set('caption',caption);
  form.set('parse_mode','HTML');
  form.set('reply_markup',JSON.stringify(markup));
  form.set('photo',new Blob([image],{type:'image/png'}),'github-mark.png');
  const result = await telegramCall(token,'sendPhoto',form);
  if (result.ok) return true;
  if (result.status!==400) return false;
  return (await telegramCall(token,'sendMessage',{
    chat_id:chatId,text:caption,parse_mode:'HTML',reply_markup:markup
  })).ok;
}

async function publishNewGitHubCommits(env,now) {
  const token = env.TELEGRAM_BOT_TOKEN?.trim();
  const chatId = env.TELEGRAM_CHAT_ID?.trim();
  if (!/^\d+:[A-Za-z0-9_-]+$/.test(token||'') || !/^-\d+$/.test(chatId||'')) return;
  const firstPage = await githubCommitPage(1);
  if (!Array.isArray(firstPage) || !/^[a-f0-9]{40}$/.test(firstPage[0]?.sha||'')) return;
  await env.DB.prepare('INSERT OR IGNORE INTO telegram_github_state (id,sha) VALUES (1,?)').bind(firstPage[0].sha).run();
  const state = await env.DB.prepare('UPDATE telegram_github_state SET lease_until=? WHERE id=1 AND lease_until<=? AND sha<>? RETURNING sha')
    .bind(now+240,now,firstPage[0].sha).first();
  if (!state) return;
  try {
    const commits = firstPage.slice();
    for (let page=2;page<=4 && !commits.some(commit=>commit.sha===state.sha);page++) {
      const next = await githubCommitPage(page);
      if (!Array.isArray(next) || !next.length) break;
      commits.push(...next);
    }
    const previous = commits.findIndex(commit=>commit.sha===state.sha);
    if (previous<0) {
      console.warn('Telegram GitHub feed could not find the previous commit.');
      return;
    }
    for (const commit of commits.slice(0,previous).reverse().slice(0,10)) {
      if (!/^[a-f0-9]{40}$/.test(commit.sha) || !await postGitHubCommit(token,chatId,commit)) break;
      await env.DB.prepare('UPDATE telegram_github_state SET sha=? WHERE id=1').bind(commit.sha).run();
    }
  } finally {
    await env.DB.prepare('UPDATE telegram_github_state SET lease_until=0 WHERE id=1').run();
  }
}
