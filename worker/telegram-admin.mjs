function telegramAdminToken(env) {
  const token=env.TELEGRAM_BOT_TOKEN?.trim();
  return /^\d+:[A-Za-z0-9_-]+$/.test(token||'') ? token : null;
}

async function startTelegramLink(env,user,now) {
  const token=telegramAdminToken(env);
  if (!token) return answer('Der Telegram-Bot ist noch nicht eingerichtet.',503);
  const bot=await telegramCall(token,'getMe',{});
  const username=bot.value?.username;
  if (!bot.ok || !/^[a-zA-Z0-9_]{5,32}$/.test(username||'')) {
    return answer('Der Telegram-Bot ist gerade nicht erreichbar.',502);
  }
  const code=crypto.randomUUID().replaceAll('-','');
  const expires=now+300;
  const linked=await env.DB.prepare(
    "INSERT INTO atlas_admin_telegram (alias,link_digest,link_expires) SELECT ?,?,? WHERE ?='admin' OR EXISTS (SELECT 1 FROM atlas_admin_users WHERE alias=?) ON CONFLICT(alias) DO UPDATE SET link_digest=excluded.link_digest,link_expires=excluded.link_expires WHERE telegram_id IS NULL RETURNING alias"
  ).bind(user.alias,await hash(code),expires,user.alias,user.alias).first();
  if (!linked) return answer('Dieses Konto ist bereits mit Telegram verbunden.',409);
  return Response.json({url:'https://t.me/'+username+'?start='+code,expires},{headers});
}

async function handleTelegramAdmin(env,token,update,now) {
  const message=update.message;
  const from=message?.from;
  if (message?.chat?.type!=='private' || !Number.isSafeInteger(from?.id) || from.id<=0 ||
      from.is_bot || message.chat.id!==from.id || !Number.isSafeInteger(message.date) ||
      message.date<=now-300 || typeof message.text!=='string') return;
  const command=/^\/([a-z]+)(?:@[a-zA-Z0-9_]+)?(?:\s+([\s\S]*))?$/i.exec(message.text.trim());
  if (!command) return;
  const name=command[1].toLowerCase();
  const input=command[2]?.trim()||'';
  const reply=(text)=>telegramCall(token,'sendMessage',{chat_id:from.id,text});

  if (name==='start' && /^[a-f0-9]{32}$/.test(input)) {
    const username=/^[a-zA-Z0-9_]{1,32}$/.test(from.username||'') ? from.username : null;
    const linked=await env.DB.prepare(
      'UPDATE atlas_admin_telegram SET telegram_id=?,username=?,link_digest=NULL,link_expires=0 WHERE link_digest=? AND link_expires>? AND telegram_id IS NULL AND NOT EXISTS (SELECT 1 FROM atlas_admin_telegram WHERE telegram_id=?) RETURNING alias'
    ).bind(from.id,username,await hash(input),now,from.id).first();
    if (linked) return reply('Telegram linked to Klangatlas as '+linked.alias+'. Use /help to see your commands.');
    return reply('This link is expired, already used, or your Telegram account is already linked. Open the dashboard to manage the connection.');
  }

  const actor=await env.DB.prepare('SELECT alias,can_maintain,can_message FROM atlas_admin_telegram WHERE telegram_id=?').bind(from.id).first();
  if (!actor) {
    if (['start','help','whoami','status','offline','online','msg'].includes(name)) {
      return reply('Link your Telegram account from the Klangatlas admin dashboard first.');
    }
    return;
  }
  const owner=actor.alias==='admin';
  const canMaintain=owner || actor.can_maintain===1;
  const canMessage=owner || actor.can_message===1;
  const maintenancePermission="EXISTS (SELECT 1 FROM atlas_admin_telegram WHERE alias=? AND telegram_id=? AND (alias='admin' OR can_maintain=1))";
  switch (name) {
    case 'start':
    case 'help':
      return reply([
        '/status — check whether Klangatlas is online',
        '/whoami — show your linked account and permissions',
        ...(canMaintain?['/offline [minutes] — pause for 30 minutes by default','/online — bring Klangatlas back online']:[]),
        ...(canMessage?['/msg <text> — post a message in General']:[])
      ].join('\n'));
    case 'whoami':
      return reply('Linked as '+actor.alias+(from.username?' (@'+from.username+')':'')+'.\nMaintenance: '+(canMaintain?'allowed':'denied')+'\nGroup messages: '+(canMessage?'allowed':'denied'));
    case 'status': {
      const state=await atlasPause(env.DB,now);
      if (state.manual) return reply('Klangatlas is paused manually.');
      if (state.until) return reply('Klangatlas is paused until '+telegramTime(state.until)+'.');
      return reply('Klangatlas is online.');
    }
    case 'offline': {
      if (!canMaintain) return reply('You do not have permission to change maintenance mode.');
      const minutes=input ? Number(input) : 30;
      if (input && (!/^\d{1,4}$/.test(input) || minutes<1 || minutes>1440)) return reply('Usage: /offline [minutes]. Choose 1 to 1440 minutes.');
      const until=now+minutes*60;
      const result=await env.DB.prepare(
        'UPDATE atlas_telegram_maintenance SET pause_until=? WHERE id=1 AND NOT EXISTS (SELECT 1 FROM atlas_settings WHERE id=1 AND paused=1) AND '+maintenancePermission
      ).bind(until,actor.alias,from.id).run();
      return reply(result.meta.changes ? 'Klangatlas is paused until '+telegramTime(until)+'.' : 'The site is already paused manually, or your permission changed. Use /status to check.');
    }
    case 'online': {
      if (!canMaintain) return reply('You do not have permission to change maintenance mode.');
      const [,result]=await env.DB.batch([
        env.DB.prepare('UPDATE atlas_settings SET paused=0 WHERE id=1 AND '+maintenancePermission).bind(actor.alias,from.id),
        env.DB.prepare('UPDATE atlas_telegram_maintenance SET pause_until=0 WHERE id=1 AND '+maintenancePermission).bind(actor.alias,from.id)
      ]);
      return reply(result.meta.changes ? 'Klangatlas is online.' : 'Your maintenance permission changed.');
    }
    case 'msg': {
      if (!canMessage) return reply('You do not have permission to send group messages.');
      if (!input || input.length>3500) return reply('Usage: /msg <text> (up to 3500 characters).');
      const chatId=env.TELEGRAM_CHAT_ID?.trim();
      if (!/^-\d+$/.test(chatId||'')) return reply('The Telegram group is not configured.');
      const posted=await telegramCall(token,'sendMessage',{
        chat_id:chatId,text:'Message from '+actor.alias+'\n\n'+input,link_preview_options:{is_disabled:true}
      });
      return reply(posted.ok ? 'Message sent to General.' : 'Telegram did not confirm delivery. Check General before trying again.');
    }
    default:
      return reply('Unknown command. Use /help.');
  }
}

function telegramTime(until) {
  return new Intl.DateTimeFormat('en-GB',{
    timeZone:'Europe/Berlin',dateStyle:'medium',timeStyle:'short'
  }).format(new Date(until*1000))+' (Berlin time)';
}

async function pollTelegramCommands(env) {
  const token=telegramAdminToken(env);
  if (!token) return;
  const now=Math.floor(Date.now()/1000), lease=now+120;
  const poll=await env.DB.prepare(
    'UPDATE telegram_command_poll SET lease_until=?, cursor=CASE WHEN received_at<=? THEN 0 ELSE cursor END WHERE id=1 AND lease_until<=? RETURNING cursor'
  ).bind(lease,now-6*86400,now).first();
  if (!poll) return;
  try {
    const updates=await telegramCall(token,'getUpdates',{offset:poll.cursor||undefined,limit:5,timeout:0,allowed_updates:['message']});
    const status=updates.ok && Array.isArray(updates.value) ? 200 : (updates.status ?? 0);
    await env.DB.prepare('UPDATE telegram_command_poll SET checked_at=?,last_status=? WHERE id=1 AND lease_until=?')
      .bind(now,status,lease).run();
    if (status!==200) {
      console.warn('Telegram command polling failed.',status);
      return;
    }
    for (const update of updates.value) {
      if (!Number.isSafeInteger(update.update_id) || update.update_id<0) continue;
      // Claim each update before executing a command that might send a group message.
      const claimed=await env.DB.prepare(
        'UPDATE telegram_command_poll SET cursor=?,received_at=? WHERE id=1 AND lease_until=? AND cursor<=? RETURNING id'
      ).bind(update.update_id+1,now,lease,update.update_id).first();
      if (claimed) {
        try { await handleTelegramAdmin(env,token,update,now); }
        catch { console.warn('Telegram admin command could not be completed.'); }
      }
    }
  } finally {
    await env.DB.prepare('UPDATE telegram_command_poll SET lease_until=0 WHERE id=1 AND lease_until=?').bind(lease).run();
  }
}
