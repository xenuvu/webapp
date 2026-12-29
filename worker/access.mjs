const lifetime = 30 * 60;
const cookieName = '__Host-atlas';
const lockedPage = LOCKED_PAGE;
const publicArtwork = new Set([
  '/favicon.svg', '/developer-mark.svg', '/photos/dusk-shore.jpg',
  '/dusk-system.css', '/dusk-gate.css', '/dusk-gate.js', '/dusk-documents.css',
  '/wix-display.woff2', '/wix-text.woff2'
]);
const headers = {
  'Cache-Control':'private, no-store',
  'X-Content-Type-Options':'nosniff',
  'X-Frame-Options':'DENY',
  'Strict-Transport-Security':'max-age=31536000',
  'X-Permitted-Cross-Domain-Policies':'none',
  'Cross-Origin-Opener-Policy':'same-origin',
  'Referrer-Policy':'same-origin',
  'Permissions-Policy':'camera=(), microphone=(), geolocation=()',
  'Cross-Origin-Resource-Policy':'same-origin',
  'Content-Security-Policy':"default-src 'self'; script-src 'self'; script-src-attr 'none'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
};
// Hash trusted inline scripts in static HTML templates; never permit arbitrary inline scripts.
let authPolicy;
async function authenticationHeaders() {
  if (!authPolicy) {
    authPolicy = (async()=>{
      const atlasMarkup = assets['/index.html'] ? new TextDecoder().decode(Uint8Array.from(atob(assets['/index.html'][1]),c=>c.charCodeAt(0))) : '';
      const scripts = [LOCKED_PAGE, ADMIN_PAGE, ADMIN_LOGIN, LEGAL_PAGE, maintenancePage, atlasMarkup].flatMap(page=>
        Array.from(page.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script\s*>/gi),match=>match[1]).filter(script=>script.trim())
      );
      const hashes = await Promise.all(scripts.map(async script=>{
        const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(script.replace(/\r\n?/g,'\n'))));
        return "'sha256-"+btoa(String.fromCharCode(...bytes))+"'";
      }));
      return headers['Content-Security-Policy'].replace("script-src 'self';","script-src 'self' "+[...new Set(hashes)].join(' ')+";");
    })();
  }
  return {...headers,'Content-Security-Policy':await authPolicy};
}
function answer(message, status = 200) {
  return Response.json({message}, {status, headers});
}
async function hash(value) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2,'0')).join('');
}
function clientIp(request) {
  const value = request.headers.get('CF-Connecting-IP');
  return value && /^[a-f0-9:.]{1,45}$/i.test(value) ? value : null;
}
async function html(page, request, status = 200, extraHeaders = {}) {
  return new Response(request.method === 'HEAD' ? null : page, {
    status, headers:{...await authenticationHeaders(),'Content-Type':'text/html; charset=utf-8',...extraHeaders}
  });
}
const adminCookie = '__Host-atlas-admin';
const challengeCookie = '__Host-atlas-challenge';
function cookieToken(request, name) {
  return request.headers.get('Cookie')?.match(new RegExp('(?:^|;\\s*)'+name+'=([a-f0-9-]{36})(?:;|$)'))?.[1] || '';
}
function setCookie(name, token, age) {
  return name+'='+token+'; Path=/; Secure; HttpOnly; SameSite=Strict; Max-Age='+age;
}
function loginPage(request, message = '', status = 200, stage = 'alias', alias = '', nonce = '') {
  const page = ADMIN_LOGIN.replace('STATUS_MESSAGE',()=>escapeLegal(message))
    .replace('LOGIN_ERROR',status>=400?'data-error':'')
    .replace('CODE_ERROR',stage==='verify'&&status===403?'aria-invalid="true"':'')
    .replace('ALIAS_STAGE',stage==='alias'?'':'hidden')
    .replace('SEND_STAGE',stage==='send'?'':'hidden')
    .replace('VERIFY_STAGE',stage==='verify'?'':'hidden')
    .replace('ALIAS_VALUE',()=>escapeLegal(alias));
  return html(page,request,status,nonce?{'Set-Cookie':setCookie(challengeCookie,nonce,600)}:{});
}
function adminRedirect(token = '', age = 0) {
  const h = new Headers({...headers,Location:token&&age>0?'/admin?welcome=1':'/admin'});
  h.append('Set-Cookie',setCookie(adminCookie,token,age));
  h.append('Set-Cookie',setCookie(challengeCookie,'',0));
  return new Response(null,{status:303,headers:h});
}
function adminConfigurationError(env) {
  if (!env.RESEND_API_KEY?.trim()) return 'Mailversand nicht konfiguriert (MAIL_KEY).';
  if (!env.ATLAS_ADMIN_EMAIL?.trim()) return 'Mailversand nicht konfiguriert (MAIL_RECIPIENT).';
  if (!env.ATLAS_MAIL_FROM?.trim()) return 'Mailversand nicht konfiguriert (MAIL_SENDER).';
  if ((env.ATLAS_OTP_SECRET?.trim().length || 0)<32) return 'Sicherheitsschlüssel fehlt oder ist zu kurz (OTP_SECRET: mindestens 32 Zeichen).';
  return null;
}
async function adminDigest(env, nonce, code) {
  const enc=new TextEncoder();
  const key=await crypto.subtle.importKey('raw',enc.encode(env.ATLAS_OTP_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode(nonce+':'+code))),b=>b.toString(16).padStart(2,'0')).join('');
}
function sixDigitCode() {
  const bytes=new Uint32Array(1);
  do {crypto.getRandomValues(bytes);} while(bytes[0]>=4294000000);
  return String(bytes[0]%1000000).padStart(6,'0');
}
function adminAlias(value) {
  const alias=String(value||'').trim().toLowerCase();
  return /^[a-z0-9][a-z0-9_-]{1,23}$/.test(alias)?alias:'';
}
async function getAdminUser(env,alias) {
  if(alias==='admin') return env.ATLAS_ADMIN_EMAIL?.trim()?{alias,email:env.ATLAS_ADMIN_EMAIL,owner:true}:null;
  if(!alias) return null;
  const row=await env.DB.prepare('SELECT alias,email FROM atlas_admin_users WHERE alias=?').bind(alias).first();
  return row?{...row,owner:false}:null;
}
async function rateLimit(env,request,scope,limit,now,global=false) {
  const key=await adminDigest(env,'throttle:'+scope,global?'global':clientIp(request)||'unknown');
  const row=await env.DB.prepare('INSERT INTO atlas_admin_throttle(key,attempts,expires) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN expires<=? THEN 1 ELSE attempts+1 END, expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END WHERE expires<=? OR attempts<? RETURNING key')
    .bind(key,now+600,now,now,now,limit).first();
  return Boolean(row);
}
async function boundedForm(request,limit=1024) {
  if(request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()!=='application/x-www-form-urlencoded') return null;
  const length=request.headers.get('Content-Length');
  if(length!==null&&(!/^\d+$/.test(length)||Number(length)>limit))return null;
  if(!request.body)return new URLSearchParams();
  const reader=request.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
  let size=0,body='';
  try{
    while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>limit){await reader.cancel();return null;}body+=decoder.decode(value,{stream:true});}
    body+=decoder.decode();return new URLSearchParams(body);
  }catch{try{await reader.cancel();}catch{}return null;}finally{reader.releaseLock();}
}
async function adminForm(request) {return boundedForm(request,1024);}
async function identifyAdmin(request,env,now) {
  const error=adminConfigurationError(env);
  if(error) return loginPage(request,error,503);
  if(!await rateLimit(env,request,'identify',15,now)) return loginPage(request,'Zu viele Anfragen. Bitte versuche es in zehn Minuten erneut.',429);
  const form=await adminForm(request);
  const alias=adminAlias(form?.get('alias'));
  if(!await getAdminUser(env,alias)) return loginPage(request,'Kürzel nicht erkannt.',403);
  return loginPage(request,'Kürzel bestätigt. Fordere deinen E-Mail-Code an.',200,'send',alias);
}
async function sendAdminCode(request,env,now) {
  const error=adminConfigurationError(env);
  if(error) return loginPage(request,error,503);
  if(!await rateLimit(env,request,'send',5,now)) return loginPage(request,'Zu viele Anfragen. Bitte versuche es in zehn Minuten erneut.',429);
  const form=await adminForm(request);
  const alias=adminAlias(form?.get('alias'));
  const user=await getAdminUser(env,alias);
  if(!user) return loginPage(request,'Kürzel nicht erkannt.',403);
  const existing=await env.DB.prepare('SELECT nonce FROM atlas_admin_challenge_v2 WHERE alias=? AND expires>?').bind(alias,now).first();
  if(existing) {
    if(existing.nonce===cookieToken(request,challengeCookie)) return loginPage(request,'Ein Code wurde bereits angefordert.',200,'verify');
    return loginPage(request,'Ein Code ist bereits aktiv. Bitte warte bis zum Ablauf.',429,'send',alias);
  }
  if(!await rateLimit(env,null,'admin-mail-global',20,now,true)) return loginPage(request,'Zu viele Code-Anfragen. Bitte versuche es in zehn Minuten erneut.',429,'send',alias);
  const nonce=crypto.randomUUID(), code=sixDigitCode();
  const row=await env.DB.prepare('INSERT INTO atlas_admin_challenge_v2(alias,nonce,digest,expires) VALUES (?,?,?,?) ON CONFLICT(alias) DO UPDATE SET nonce=excluded.nonce,digest=excluded.digest,expires=excluded.expires,attempts=0 WHERE expires<=? RETURNING alias')
    .bind(alias,nonce,await adminDigest(env,nonce,code),now+600,now).first();
  if(!row) return loginPage(request,'Ein Code ist bereits aktiv. Bitte warte bis zum Ablauf.',429,'send',alias);
  let sent=false;
  try {
    const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+env.RESEND_API_KEY,'Content-Type':'application/json','Idempotency-Key':'admin-'+nonce},body:JSON.stringify({from:env.ATLAS_MAIL_FROM,to:[user.email],subject:'Dein Anmeldecode für die Klangatlas-Verwaltung',text:'Anmeldecode: '+code+'\nGültig für zehn Minuten.'}),signal:AbortSignal.timeout(10000)});
    sent=response.ok;
  } catch {}
  if(!sent) {
    await env.DB.prepare('UPDATE atlas_admin_challenge_v2 SET expires=?, attempts=5 WHERE nonce=?').bind(now+60,nonce).run();
    return loginPage(request,'Versand fehlgeschlagen. Versuche es in einer Minute erneut.',503,'send',alias);
  }
  return loginPage(request,'Der Anmeldecode wurde versendet.',200,'verify','',nonce);
}
async function verifyAdminCode(request,env,now) {
  const error=adminConfigurationError(env);
  if(error) return loginPage(request,error,503);
  const nonce=cookieToken(request,challengeCookie);
  const code=normalizeAccessCode((await adminForm(request))?.get('code')||'');
  if(nonce && /^\d{6}$/.test(code)) {
    const row=await env.DB.prepare('UPDATE atlas_admin_challenge_v2 SET attempts=attempts+1 WHERE nonce=? AND expires>? AND attempts<5 RETURNING alias').bind(nonce,now).first();
    if(row && await getAdminUser(env,row.alias)) {
      const digest=await adminDigest(env,nonce,code);
      const token=crypto.randomUUID();
      const [inserted]=await env.DB.batch([
        env.DB.prepare('INSERT INTO atlas_admin_sessions_v2(digest,session_id,alias,signed_in,expires) SELECT ?,?,alias,?,? FROM atlas_admin_challenge_v2 WHERE nonce=? AND digest=? AND expires>? AND (alias=\'admin\' OR EXISTS(SELECT 1 FROM atlas_admin_users WHERE atlas_admin_users.alias=atlas_admin_challenge_v2.alias))')
          .bind(await hash(token),crypto.randomUUID(),now,now+lifetime,nonce,digest,now),
        env.DB.prepare('DELETE FROM atlas_admin_challenge_v2 WHERE nonce=? AND digest=?').bind(nonce,digest)
      ]);
      if(inserted.meta.changes===1) return adminRedirect(token,lifetime);
    }
  }
  return loginPage(request,'Der Code ist falsch, abgelaufen oder nach fünf Versuchen gesperrt.',403,nonce?'verify':'alias');
}
async function purgeSessions(db,now) {
  await db.batch([
    db.prepare('DELETE FROM atlas_logins WHERE expires<=? OR revoked=1').bind(now),
    db.prepare('DELETE FROM atlas_assigned_access WHERE expires<=?').bind(now-7*86400),
    db.prepare('DELETE FROM atlas_admin_sessions_v2 WHERE signed_in<=?').bind(now-86400),
    db.prepare('UPDATE class_access SET sealed_code=NULL WHERE expires<=? AND sealed_code IS NOT NULL').bind(now),
    db.prepare('DELETE FROM atlas_admin_challenge_v2 WHERE expires<=?').bind(now),
    db.prepare('DELETE FROM atlas_admin_throttle WHERE expires<=?').bind(now),
    db.prepare('UPDATE atlas_admin_telegram SET link_digest=NULL,link_expires=0 WHERE link_digest IS NOT NULL AND link_expires<=?').bind(now),
    db.prepare('DELETE FROM atlas_admin_sessions WHERE expires<=?').bind(now),
    db.prepare('DELETE FROM atlas_admin_challenge WHERE expires<=?').bind(now)
  ]);
}
async function atlasPause(db,now) {
  const row=await db.prepare('SELECT started,deadline FROM atlas_availability WHERE id=1 AND started<=? AND deadline>? AND deadline<=started+3600').bind(now,now).first();
  return {manual:!row,onlineUntil:row?.deadline||0,started:row?.started||0};
}
const maintenancePage = MAINTENANCE_PAGE;
async function admin(request,url,env,now) {
  if(request.method==='POST' && request.headers.get('Origin')!==url.origin) return answer('Anfrage abgelehnt.',403);
  if(request.method==='POST' && url.pathname==='/admin/identify') return identifyAdmin(request,env,now);
  if(request.method==='POST' && url.pathname==='/admin/send') return sendAdminCode(request,env,now);
  if(request.method==='POST' && url.pathname==='/admin/verify') return verifyAdminCode(request,env,now);
  const token=cookieToken(request,adminCookie), digest=token&&await hash(token);
  if(request.method==='POST' && url.pathname==='/admin/logout') {
    if(digest) await env.DB.prepare('UPDATE atlas_admin_sessions_v2 SET revoked=1 WHERE digest=?').bind(digest).run();
    return adminRedirect();
  }
  const session=digest&&await env.DB.prepare('SELECT alias,session_id FROM atlas_admin_sessions_v2 WHERE digest=? AND expires>? AND revoked=0').bind(digest,now).first();
  const user=session&&await getAdminUser(env,session.alias);
  if(!user) {
    if(request.method==='GET' && url.pathname==='/admin') {
      const nonce=cookieToken(request,challengeCookie);
      const active=nonce&&await env.DB.prepare('SELECT 1 FROM atlas_admin_challenge_v2 WHERE nonce=? AND expires>? AND attempts<5').bind(nonce,now).first();
      return loginPage(request,'',200,active?'verify':'alias');
    }
    return answer('Kein Zugriff.',403);
  }
  if(request.method==='GET' && url.pathname==='/admin') return html(ADMIN_PAGE,request);
  if(['GET','HEAD'].includes(request.method) && url.pathname==='/admin/ui.js') return file(request,assets['/admin-ui/app.js']);
  if(['GET','HEAD'].includes(request.method) && url.pathname==='/admin/ui.css') return file(request,assets['/admin-ui/ui.css']);
  const day=new Date(now*1000).toISOString().slice(0,10);
  if(request.method==='GET' && url.pathname==='/admin/data') {
    await purgeSessions(env.DB,now);
    const [views,code,logins,history]=await env.DB.batch([
      env.DB.prepare('SELECT page_views FROM atlas_visits WHERE day=?').bind(day),
      env.DB.prepare("SELECT expires,sent,CASE WHEN sealed_code IS NOT NULL AND sent=1 AND attempts<100 THEN 1 ELSE 0 END AS revealable FROM class_access WHERE id=1 AND expires>? AND code_hash LIKE 'v2:%'").bind(now),
      env.DB.prepare('SELECT l.session_id,l.signed_in,l.expires,l.revoked,CASE WHEN l.revoked=0 AND l.expires>? AND (c.session_token=l.code_generation OR l.code_generation=\'owner-atlas\' OR EXISTS(SELECT 1 FROM atlas_assigned_access a WHERE a.id=l.code_generation AND a.expires>?)) THEN 1 ELSE 0 END AS active FROM atlas_logins l LEFT JOIN class_access c ON c.id=1 ORDER BY l.signed_in DESC LIMIT 200').bind(now,now),
      env.DB.prepare('SELECT day,page_views FROM atlas_visits WHERE day>=? AND day<=? ORDER BY day').bind(new Date((now-29*86400)*1000).toISOString().slice(0,10),day)
    ]);
    const admins=user.owner?(await env.DB.prepare(
      'SELECT u.alias,u.email,u.created,t.telegram_id IS NOT NULL AS telegram_linked,t.username AS telegram_username,COALESCE(t.can_maintain,0) AS telegram_maintain,COALESCE(t.can_message,0) AS telegram_message FROM atlas_admin_users u LEFT JOIN atlas_admin_telegram t ON t.alias=u.alias ORDER BY u.alias'
    ).all()).results:[];
    const telegram=await env.DB.prepare('SELECT telegram_id IS NOT NULL AS linked,username FROM atlas_admin_telegram WHERE alias=?').bind(user.alias).first();
    const adminSessions=(await env.DB.prepare('SELECT session_id,alias,signed_in,expires,revoked,CASE WHEN expires>? AND revoked=0 THEN 1 ELSE 0 END AS active FROM atlas_admin_sessions_v2 WHERE (?=1 OR alias=?) ORDER BY signed_in DESC LIMIT 200').bind(now,user.owner?1:0,user.alias).all()).results;
    const assigned=user.owner?(await env.DB.prepare('SELECT id,label,expires FROM atlas_assigned_access ORDER BY label').all()).results:[];
    const pause=await atlasPause(env.DB,now);
    let publicDnsState='legacy';
    if(splitAtlas(env)) {
      if(!atlasDnsConfigured(env)) publicDnsState='unconfigured';
      else try { publicDnsState=(await atlasPublicRecords(env)).length ? 'present' : 'absent'; }
      catch { publicDnsState='unknown'; }
    }
    return Response.json({paused:pause.manual,onlineUntil:pause.onlineUntil,publicDnsState,views:views.results[0]?.page_views??0,analytics:{today:day,days:history.results},code:code.results[0]??null,logins:logins.results,me:{alias:user.alias,owner:user.owner,session_id:session.session_id,telegram},admins,adminSessions,assigned},{headers});
  }
  if(request.method!=='POST') return answer('Anfrage abgelehnt.',403);
  switch(url.pathname) {
    case '/admin/reveal-code':
    case '/admin/send-class-telegram': {
      const resend = url.pathname.endsWith('/send-class-telegram');
      if(!user.owner) return answer('Nur der Hauptadmin kann den Klassencode anzeigen.',403);
      if((env.ATLAS_OTP_SECRET?.trim().length||0)<32) return answer('Sicherheitskonfiguration fehlt.',503);
      if(!await rateLimit(env,request,resend?'class-telegram-resend':'class-reveal',resend?3:12,now))return answer('Zu viele Anzeigen. Bitte versuche es später erneut.',429);
      const row=await env.DB.prepare("SELECT sealed_code,session_token,expires,code_hash FROM class_access WHERE id=1 AND expires>? AND sent=1 AND attempts<100 AND code_hash LIKE 'v2:%'").bind(now).first();
      if(!row)return answer('Es ist kein gültiger Klassencode aktiv.',409);
      if(!row.sealed_code)return answer('Dieser ältere Code kann nicht angezeigt werden. Verwende die E-Mail oder fordere nach Ablauf einen neuen Code an.',409);
      try{
        const code=await openClassCode(env,row);
        if(!/^\d{6}$/.test(code)||await classDigest(env,code)!==row.code_hash)return answer('Der Code konnte nicht sicher gelesen werden.',409);
        const stillCurrent=await env.DB.prepare('SELECT 1 FROM class_access WHERE id=1 AND session_token=? AND expires>? AND sent=1 AND attempts<100').bind(row.session_token,Math.floor(Date.now()/1000)).first();
        if(!stillCurrent)return answer('Der Klassencode ist nicht mehr gültig.',409);
        if (resend) {
          const error=await sendClassTelegram(env,code,row);
          return error ? answer(error,502) : answer('Der gültige Klassencode wurde an Telegram gesendet.');
        }
        return Response.json({code,expires:row.expires},{headers});
      }catch{return answer('Der Code konnte nicht sicher gelesen werden.',409);}
    }
    case '/admin/pause':
      await env.DB.prepare('DELETE FROM atlas_availability WHERE id=1').run();
      return await syncAtlasPublicDns(env,false) ? answer('Atlas offline.') : answer('Zugriff gesperrt. DNS-Abschaltung noch nicht bestätigt; wird erneut geprüft.',502);
    case '/admin/resume': {
      if(splitAtlas(env) && !atlasDnsConfigured(env)) return answer('DNS-Steuerung fehlt. Der Atlas bleibt offline.',503);
      const value=(await adminForm(request))?.get('minutes')??'60';
      if(!/^(?:[1-9]|[1-5][0-9]|60)$/.test(value)) return answer('Bitte 1 bis 60 Minuten wählen.',400);
      const result=await env.DB.prepare('INSERT INTO atlas_availability(id,started,deadline) VALUES(1,?,?) ON CONFLICT(id) DO UPDATE SET started=excluded.started,deadline=excluded.deadline WHERE deadline<=excluded.started').bind(now,now+Number(value)*60).run();
      if(!result.meta.changes) return answer('Der Atlas ist bereits online.',409);
      if(!await syncAtlasPublicDns(env,true)) {
        await env.DB.prepare('DELETE FROM atlas_availability WHERE id=1 AND started=? AND deadline=?').bind(now,now+Number(value)*60).run();
        await syncAtlasPublicDns(env);
        return answer('DNS-Aktivierung nicht bestätigt. Der Atlas wurde wieder gesperrt.',502);
      }
      return answer('Atlas für '+value+' Minuten online. DNS-Änderungen können verzögert sichtbar werden.');
    }
    case '/admin/telegram-link':
      if (!await rateLimit(env,request,'telegram-link',12,now)) return answer('Zu viele Anfragen. Bitte versuche es später erneut.',429);
      return startTelegramLink(env,user,now);
    case '/admin/telegram-unlink': {
      const form=await adminForm(request);
      if (!form) return answer('Ungültige Anfrage.',400);
      const alias=form.has('alias') ? adminAlias(form.get('alias')) : user.alias;
      if (!alias || (!user.owner && alias!==user.alias)) return answer('Kein Zugriff.',403);
      await env.DB.prepare('UPDATE atlas_admin_telegram SET telegram_id=NULL,username=NULL,link_digest=NULL,link_expires=0 WHERE alias=?').bind(alias).run();
      return answer('Telegram-Verbindung getrennt.');
    }
    case '/admin/telegram-permission': {
      if (!user.owner) return answer('Nur der Hauptadmin kann Telegram-Rechte vergeben.',403);
      const form=await adminForm(request);
      const alias=adminAlias(form?.get('alias')), permission=form?.get('permission'), enabled=form?.get('enabled');
      if (!alias || alias==='admin' || !['maintenance','messages'].includes(permission) || !['0','1'].includes(enabled)) {
        return answer('Ungültiges Konto oder Telegram-Recht.',400);
      }
      const column=permission==='maintenance'?'can_maintain':'can_message';
      const result=await env.DB.prepare(
        'INSERT INTO atlas_admin_telegram (alias,'+column+') SELECT alias,? FROM atlas_admin_users WHERE alias=? ON CONFLICT(alias) DO UPDATE SET '+column+'=excluded.'+column
      ).bind(Number(enabled),alias).run();
      return result.meta.changes ? answer('Telegram-Recht gespeichert.') : answer('Admin-Konto nicht gefunden.',404);
    }
    case '/admin/assigned-save': {
      if(!user.owner) return answer('Nur der Hauptadmin verwaltet zugeteilte Zugänge.',403);
      if(!assignedConfigured(env)) return answer('Zugewiesene Zugänge sind nicht konfiguriert.',503);
      const form=await adminForm(request),label=(form?.get('label')||'').trim(),code=normalizeAccessCode(form?.get('code')||'');
      if(!label||label.length>60||/[\u0000-\u001f]/.test(label)||!/^\d{6}$/.test(code))return answer('Bitte eine Bezeichnung und sechs Ziffern eingeben.',400);
      const id='assigned:'+crypto.randomUUID(),digest=await assignedDigest(env,code);
      const duplicate=await env.DB.prepare('SELECT label FROM atlas_assigned_access WHERE digest=? AND label<>? COLLATE NOCASE').bind(digest,label).first();
      if(duplicate)return answer('Dieser Code ist bereits vergeben.',409);
      const previous=await env.DB.prepare('SELECT id FROM atlas_assigned_access WHERE label=? COLLATE NOCASE').bind(label).first();
      const statements=[env.DB.prepare('INSERT INTO atlas_assigned_access(id,label,digest,expires) VALUES (?,?,?,?) ON CONFLICT(label) DO UPDATE SET id=excluded.id,digest=excluded.digest,expires=excluded.expires').bind(id,label,digest,now+7*86400)];
      if(previous)statements.push(env.DB.prepare('DELETE FROM atlas_logins WHERE code_generation=?').bind(previous.id));
      await env.DB.batch(statements);
      return answer('Zugang für sieben Tage gespeichert.');
    }
    case '/admin/assigned-extend':
    case '/admin/assigned-remove': {
      if(!user.owner)return answer('Nur der Hauptadmin verwaltet zugeteilte Zugänge.',403);
      const id=(await adminForm(request))?.get('id')||'';
      if(!/^assigned:[a-f0-9-]{36}$/.test(id))return answer('Ungültiger Zugang.',400);
      if(url.pathname.endsWith('/extend')){
        const r=await env.DB.prepare('UPDATE atlas_assigned_access SET expires=? WHERE id=?').bind(now+7*86400,id).run();
        return r.meta.changes?answer('Gültigkeit auf sieben Tage ab jetzt verlängert.'):answer('Zugang nicht gefunden.',404);
      }
      const [r]=await env.DB.batch([env.DB.prepare('DELETE FROM atlas_assigned_access WHERE id=?').bind(id),env.DB.prepare('DELETE FROM atlas_logins WHERE code_generation=?').bind(id)]);
      return r.meta.changes?answer('Zugang entzogen.'):answer('Zugang nicht gefunden.',404);
    }
    case '/admin/revoke':
      await env.DB.batch([
        env.DB.prepare('UPDATE class_telegram_messages SET disabled_by=? WHERE session_token=(SELECT session_token FROM class_access WHERE id=1) AND expires>?').bind(user.alias,now),
        env.DB.prepare('DELETE FROM class_access WHERE id=1'),
        env.DB.prepare("UPDATE atlas_logins SET revoked=1 WHERE code_generation<>'owner-atlas' AND code_generation NOT LIKE 'assigned:%' AND expires>?").bind(now)
      ]);
      return answer('Klassencode und laufende Klassenanmeldungen wurden deaktiviert.');
    case '/admin/request':
      return requestCode(env,now);
    case '/admin/revoke-all-visitors': {
      if(!user.owner) return answer('Nur der Hauptadmin kann alle Besucher abmelden.',403);
      const r=await env.DB.prepare("UPDATE atlas_logins SET revoked=1 WHERE revoked=0 AND expires>?").bind(now).run();
      return answer(String(r.meta.changes||0)+' Besucher-Sitzungen beendet. Der Klassencode bleibt unverändert.');
    }
    case '/admin/revoke-session': {
      const form=await adminForm(request),id=form?.get('id')||'';
      if(!/^[a-f0-9-]{32,36}$/.test(id)) return answer('Ungültige Anmeldung.',400);
      const r=await env.DB.prepare('UPDATE atlas_logins SET revoked=1 WHERE session_id=? AND revoked=0').bind(id).run();
      return r.meta.changes?answer('Anmeldung wurde gesperrt.'):answer('Anmeldung nicht gefunden oder bereits gesperrt.',404);
    }
    case '/admin/revoke-admin-session': {
      const form=await adminForm(request),id=form?.get('id')||'';
      if(!/^[a-f0-9-]{36}$/.test(id)) return answer('Ungültige Anmeldung.',400);
      const r=await env.DB.prepare('UPDATE atlas_admin_sessions_v2 SET revoked=1 WHERE session_id=? AND revoked=0 AND (?=1 OR alias=?)').bind(id,user.owner?1:0,user.alias).run();
      if(id===session.session_id && r.meta.changes) return answer('Deine Sitzung wurde beendet.');
      return r.meta.changes?answer('Admin-Sitzung wurde beendet.'):answer('Sitzung nicht gefunden oder kein Zugriff.',404);
    }
    case '/admin/add-user': {
      if(!user.owner) return answer('Nur der Hauptadmin kann Admins verwalten.',403);
      const form=await adminForm(request),alias=adminAlias(form?.get('alias')),email=(form?.get('email')||'').trim();
      if(!alias||alias==='admin'||email.length>254||!/^[^\s@,;<>]+@[^\s@,;<>]+\.[^\s@,;<>]+$/.test(email)) return answer('Ungültiges Kürzel oder ungültige E-Mail-Adresse.',400);
      if(email.toLowerCase()===user.email.trim().toLowerCase()) return answer('Diese Adresse gehört bereits dem Hauptadmin.',409);
      const r=await env.DB.prepare('INSERT INTO atlas_admin_users(alias,email,created) SELECT ?,?,? WHERE NOT EXISTS(SELECT 1 FROM atlas_admin_users WHERE lower(email)=lower(?)) ON CONFLICT(alias) DO NOTHING').bind(alias,email,now,email).run();
      return r.meta.changes?answer('Admin-Zugang eingerichtet. Teile der Person ihr Kürzel mit.'):answer('Kürzel oder E-Mail-Adresse bereits vorhanden.',409);
    }
    case '/admin/remove-user': {
      if(!user.owner) return answer('Nur der Hauptadmin kann Admins verwalten.',403);
      const alias=adminAlias((await adminForm(request))?.get('alias'));
      if(!alias||alias==='admin') return answer('Dieser Zugang kann nicht entfernt werden.',400);
      const [r]=await env.DB.batch([
        env.DB.prepare('DELETE FROM atlas_admin_users WHERE alias=?').bind(alias),
        env.DB.prepare('DELETE FROM atlas_admin_challenge_v2 WHERE alias=?').bind(alias),
        env.DB.prepare('DELETE FROM atlas_admin_telegram WHERE alias=?').bind(alias),
        env.DB.prepare('UPDATE atlas_admin_sessions_v2 SET revoked=1 WHERE alias=?').bind(alias)
      ]);
      return r.meta.changes?answer('Admin-Zugang und Sitzungen entzogen.'):answer('Admin nicht gefunden.',404);
    }
    default:return answer('Nicht gefunden.',404);
  }
}
function assignedConfigured(env){return (env.ATLAS_ASSIGNED_SECRET?.length||0)>=32;}
async function assignedDigest(env,code){
  const enc=new TextEncoder(),key=await crypto.subtle.importKey('raw',enc.encode(env.ATLAS_ASSIGNED_SECRET),{name:'HMAC',hash:'SHA-256'},false,['sign']);
  return Array.from(new Uint8Array(await crypto.subtle.sign('HMAC',key,enc.encode('assigned:v1:'+code))),b=>b.toString(16).padStart(2,'0')).join('');
}
async function verifyAssigned(request,env,now){
  if(request.headers.get('Origin')!==new URL(request.url).origin)return answer('Anfrage abgelehnt.',403);
  if(!assignedConfigured(env)||(env.ATLAS_OTP_SECRET?.length||0)<32)return answer('Zugang nicht verfügbar.',503);
  const form=await boundedForm(request,256),code=normalizeAccessCode(form?.get('code')||'');
  if(!/^\d{6}$/.test(code))return answer('Bitte den sechsstelligen zugeteilten Code eingeben.',400);
  if(!await rateLimit(env,null,'assigned-verify',5,now,true))return answer('Zu viele Versuche. Bitte warte zehn Minuten.',429);
  const row=await env.DB.prepare('SELECT id,expires FROM atlas_assigned_access WHERE digest=? AND expires>?').bind(await assignedDigest(env,code),now).first();
  if(!row)return answer('Code falsch oder abgelaufen.',403);
  return createSession({session_token:row.id,expires:Math.min(row.expires,now+lifetime)},env,now);
}
async function classDigest(env,code) {
  return 'v2:'+await adminDigest(env,'class-access-v2',code);
}
// Separate encryption key (HKDF context) from the HMAC verification key. Bind ciphertext to this generation and expiry.
async function classEncryptionKey(env){
  const material=await crypto.subtle.importKey('raw',new TextEncoder().encode(env.ATLAS_OTP_SECRET),'HKDF',false,['deriveKey']);
  return crypto.subtle.deriveKey({name:'HKDF',hash:'SHA-256',salt:new TextEncoder().encode('klangatlas-class-code-v1'),info:new TextEncoder().encode('owner-display-aes-gcm')},material,{name:'AES-GCM',length:256},false,['encrypt','decrypt']);
}
function classCodeAad(token,expires){return new TextEncoder().encode('class-code:'+token+':'+expires);}
async function sealClassCode(env,code,token,expires){
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const ciphertext=new Uint8Array(await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:classCodeAad(token,expires)},await classEncryptionKey(env),new TextEncoder().encode(code)));
  return 'v1:'+btoa(String.fromCharCode(...iv,...ciphertext));
}
async function openClassCode(env,row){
  if(typeof row.sealed_code!=='string'||!row.sealed_code.startsWith('v1:'))throw Error('Invalid encrypted code');
  const bytes=Uint8Array.from(atob(row.sealed_code.slice(3)),c=>c.charCodeAt(0));
  if(bytes.length!==34)throw Error('Invalid encrypted code');
  return new TextDecoder().decode(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(0,12),additionalData:classCodeAad(row.session_token,row.expires)},await classEncryptionKey(env),bytes.slice(12)));
}
async function requestCode(env, now) {
  if (!env.RESEND_API_KEY || !env.ATLAS_CLASS_EMAIL || !env.ATLAS_MAIL_FROM) return answer('Der Mailversand ist gerade nicht verfügbar.', 503);
  if ((env.ATLAS_OTP_SECRET?.trim().length || 0)<32) return answer('Der Zugang ist noch nicht vollständig konfiguriert.',503);
  const code = sixDigitCode();
  const token = crypto.randomUUID();
  const expires = now + lifetime;
  const sealed = await sealClassCode(env,code,token,expires);
  const row = await env.DB.prepare(
    'INSERT INTO class_access (id, code_hash, session_token, expires, sealed_code) VALUES (1, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET code_hash=excluded.code_hash, session_token=excluded.session_token, expires=excluded.expires, sealed_code=excluded.sealed_code, attempts=0, sent=0 WHERE class_access.expires <= ? OR class_access.code_hash NOT LIKE \'v2:%\' RETURNING id'
  ).bind(await classDigest(env,code), token, expires, sealed, now).first();
  if (!row) return answer('Ein Klassencode wurde bereits angefordert. Frag bei der Verwaltung nach.');
  if (!await rateLimit(env,null,'class-mail-global',6,now,true)) {
    await env.DB.prepare('DELETE FROM class_access WHERE id=1 AND session_token=? AND sent=0').bind(token).run();
    return answer('Zu viele Code-Anfragen. Bitte versuche es in zehn Minuten erneut.',429);
  }
  let response;
  try {
    response = await fetch('https://api.resend.com/emails', {
      method:'POST',
      headers:{Authorization:'Bearer '+env.RESEND_API_KEY, 'Content-Type':'application/json', 'Idempotency-Key':'klangatlas-'+token},
      body:JSON.stringify({from:env.ATLAS_MAIL_FROM, to:[env.ATLAS_CLASS_EMAIL],subject:'Klassencode für den Klangatlas',text:'Ein sechsstelliger Klassencode wurde angefordert.\n\nCode: '+code+'\n\nEr gilt 30 Minuten ab Anforderung für die ganze Klasse.'}),
      signal:AbortSignal.timeout(10000)
    });
  } catch {
    await env.DB.prepare('DELETE FROM class_access WHERE id=1 AND session_token=? AND sent=0').bind(token).run();
    return answer('Der Mailversand konnte nicht bestätigt werden. Bitte fordere einen neuen Code an.',503);
  }
  if (!response.ok) {
    await env.DB.prepare('DELETE FROM class_access WHERE id=1 AND session_token=? AND sent=0').bind(token).run();
    return answer('Der Maildienst hat den Versand nicht bestätigt. Bitte versuche es erneut oder kontaktiere die Verwaltung.',503);
  }
  const sent = await env.DB.prepare('UPDATE class_access SET sent=1 WHERE id=1 AND session_token=? RETURNING id').bind(token).first();
  if (sent && (env.TELEGRAM_BOT_TOKEN || env.TELEGRAM_CHAT_ID || env.TELEGRAM_CLASS_CHAT_ID)) {
    const error = await sendClassTelegram(env,code,{expires,session_token:token,sealed_code:sealed});
    if (error) console.warn(error);
  }
  return answer('Der Klassencode wurde an die Verwaltung gesendet.');
}
function normalizeAccessCode(value) {
  return String(value??'').normalize('NFKC').replace(/[\s\u200B-\u200D\uFEFF-]/g,'');
}
async function verify(code, env, now) {
  code=normalizeAccessCode(code);
  if (!/^\d{6}$/.test(code)) return answer('Bitte gib den sechsstelligen Klassencode ein.',400);
  if ((env.ATLAS_OTP_SECRET?.trim().length || 0)<32) return answer('Der Zugang ist noch nicht vollständig konfiguriert.',503);
  const digest=await classDigest(env,code);
  const row = await env.DB.prepare(
    'UPDATE class_access SET attempts=attempts+CASE WHEN code_hash=? THEN 0 ELSE 1 END WHERE id=1 AND expires>? AND sent=1 AND attempts<100 AND code_hash LIKE \'v2:%\' RETURNING code_hash,session_token,expires'
  ).bind(digest, now).first();
  if (!row || row.code_hash !== digest) return answer('Der Code ist falsch, abgelaufen oder vorübergehend gesperrt.',403);
  return createSession(row,env,now);
}
async function createSession(row, env, now) {
  const session = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM atlas_logins WHERE expires<=? OR revoked=1').bind(now),
    env.DB.prepare('INSERT INTO atlas_logins (token, code_generation, name, signed_in, expires, session_id) VALUES (?,?,?,?,?,?)')
      .bind(await hash(session),row.session_token,'',now,row.expires,crypto.randomUUID())
  ]);
  const cookie = cookieName+'='+session+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+(row.expires-now);
  return Response.json({open:true},{headers:{...headers,'Set-Cookie':cookie}});
}
async function file(request, asset) {
  if (!asset) return new Response('Nicht gefunden',{status:404,headers});
  const [type, base64] = asset;
  const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
  const resultHeaders = {...(type.startsWith('text/html')?await authenticationHeaders():headers),'Content-Type':type,'Accept-Ranges':'bytes','Content-Length':bytes.length};
  const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get('Range') || '');
  if (!range) return new Response(request.method==='HEAD'?null:bytes,{headers:resultHeaders});
  const start = Number(range[1]), end = range[2] ? Math.min(Number(range[2]),bytes.length-1) : bytes.length-1;
  if (start>end) return new Response(null,{status:416,headers:{...headers,'Content-Range':'bytes */'+bytes.length}});
  return new Response(request.method==='HEAD'?null:bytes.slice(start,end+1),{status:206,headers:{...resultHeaders,'Content-Length':end-start+1,'Content-Range':'bytes '+start+'-'+end+'/'+bytes.length}});
}
export default {
  async scheduled(event,env,ctx) {
    const now = Math.floor(event.scheduledTime/1000);
    if (event.cron === '* * * * *') {
      if(splitAtlas(env)) ctx.waitUntil(syncAtlasPublicDns(env));
      ctx.waitUntil(markInactiveTelegramCodes(env,now));
      ctx.waitUntil(syncClassTelegramPin(env,now));
      ctx.waitUntil(pollTelegramCommands(env));
      const github=Math.floor(now/60)%5===0 ? publishGitHubActivity(env,now) : Promise.resolve();
      ctx.waitUntil(github.catch(()=>console.warn('GitHub activity check could not finish.')).then(()=>publishTelegramStatus(env,now)));
    } else {
      ctx.waitUntil(purgeSessions(env.DB,now));
    }
  },
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      const now = Math.floor(Date.now()/1000);
      if(splitAtlas(env)) {
        const isAdminPath=url.pathname==='/admin'||url.pathname.startsWith('/admin/');
        const legalPath=['/datenschutz','/impressum','/hinweise'].includes(url.pathname);
        if(url.hostname===env.ATLAS_ADMIN_HOST && env.ATLAS_ADMIN_HOST!==env.ATLAS_PUBLIC_HOST) {
          if(url.pathname==='/' && ['GET','HEAD'].includes(request.method)) return new Response(null,{status:302,headers:{...headers,Location:'/admin'}});
          if(!isAdminPath && !publicArtwork.has(url.pathname) && !legalPath) return atlasUnavailable();
        } else if(url.hostname===env.ATLAS_PUBLIC_HOST && env.ATLAS_PUBLIC_HOST!==env.ATLAS_ADMIN_HOST) {
          if(isAdminPath || url.pathname.startsWith('/admin-ui') || !atlasDnsConfigured(env) || (await atlasPause(env.DB,now)).manual) return atlasUnavailable();
        } else return atlasUnavailable();
      }
      if (['GET','HEAD'].includes(request.method) && publicArtwork.has(url.pathname)) return file(request,assets[url.pathname]);
      if (['GET','HEAD'].includes(request.method) && ['/datenschutz','/impressum','/hinweise'].includes(url.pathname)) return serveLegal(url.pathname,request,env);
      if (url.pathname==='/admin' || url.pathname.startsWith('/admin/')) return await admin(request,url,env,now);
      if (url.pathname==='/admin-ui'||url.pathname.startsWith('/admin-ui/')) return answer('Nicht gefunden.',404);
      const pause=await atlasPause(env.DB,now);
      if (pause.manual) {
        if(splitAtlas(env)) return atlasUnavailable();
        return request.method==='GET' && url.pathname==='/' ? html(maintenancePage,request,503) : answer('The atlas is temporarily paused.',503);
      }
      if (['GET','HEAD'].includes(request.method)&&url.pathname==='/teacher')return html(ASSIGNED_PAGE,request);
      if (request.method==='POST'&&url.pathname==='/access/assigned')return await verifyAssigned(request,env,now);
      if (request.method==='GET' && url.pathname==='/') {
        const day = new Date(now*1000).toISOString().slice(0,10);
        await env.DB.prepare('INSERT INTO atlas_visits VALUES (?,1) ON CONFLICT(day) DO UPDATE SET page_views=page_views+1').bind(day).run();
      }
      if (request.method==='POST'  && ['/access/request','/access/verify'].includes(url.pathname)) {
        if (request.headers.get('Origin')!==url.origin) return answer('Anfrage abgelehnt.',403);
        if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()!=='application/x-www-form-urlencoded') return answer('Ungültiges Formular.',415);
        const input=await boundedForm(request,2048);
        if(!input)return answer('Ungültiges Formular.',400);
        if ((env.ATLAS_OTP_SECRET?.trim().length || 0)<32) return answer('Der Zugang ist noch nicht vollständig konfiguriert.',503);
        const requesting=url.pathname==='/access/request';
        if (!await rateLimit(env,null,requesting?'class-request':'class-verify',requesting?40:100,now,true)) return answer('Zu viele Anfragen. Bitte versuche es in zehn Minuten erneut.',429);
        return await (url.pathname==='/access/request'
          ? requestCode(env,now)
          : verify(input.get('code')?.trim()||'',env,now));
      }
      if (!['GET','HEAD'].includes(request.method)) return answer('Anfrage abgelehnt.',405);
      const token = request.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-atlas=([0-9a-f-]{36})(?:;|$)/)?.[1];
      if (token) {
        const access = await env.DB.prepare('SELECT l.token FROM atlas_logins l LEFT JOIN class_access c ON c.id=1 WHERE l.token=? AND l.signed_in>=? AND l.expires>? AND l.revoked=0 AND (c.session_token=l.code_generation OR l.code_generation=\'owner-atlas\' OR EXISTS(SELECT 1 FROM atlas_assigned_access a WHERE a.id=l.code_generation AND a.expires>?))').bind(await hash(token),pause.started,now,now).first();
        if (access) return await file(request,assets[url.pathname==='/'?'/index.html':url.pathname]);
      }
      if (url.pathname!=='/' && url.pathname!=='/index.html') return answer('Klassencode erforderlich.',401);
      return html(lockedPage,request);
    } catch {
      return answer('Der Zugang ist vorübergehend nicht verfügbar.',503);
    }
  }
};
