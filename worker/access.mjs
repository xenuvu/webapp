const lifetime = 30 * 60;
const cookieName = '__Host-atlas';
const lockedPage = LOCKED_PAGE;
const headers = {'Cache-Control':'private, no-store', 'X-Content-Type-Options':'nosniff'};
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
function connectionInfo(request) {
  const ua = (request.headers.get('User-Agent') || '').slice(0,500);
  const os = /iPad|iPhone|iPod/.test(ua) ? 'iOS/iPadOS' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Macintosh|Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'Unbekannt';
  const browser = /Edg(?:A|iOS)?\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'Unbekannt';
  const type = /iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua)) ? 'Tablet' : /Mobile|iPhone|iPod/.test(ua) ? 'Mobilgerät' : ua ? 'Computer / anderes Gerät' : 'Unbekannt';
  const cf = request.cf || {};
  const clean = v => typeof v === 'string' ? v.slice(0,100) : '';
  return {ip:clientIp(request),device:[type,os,browser].join(' · '),location:[cf.city,cf.region,cf.country].map(clean).filter(Boolean).join(', ') || null,network:[Number.isInteger(cf.asn) ? 'AS'+cf.asn : '',clean(cf.asOrganization)].filter(Boolean).join(' · ') || null};
}
function validName(name) {
  return name && name.length <= 80 && !/[\u0000-\u001f]/.test(name);
}
function html(page, request, status = 200) {
  return new Response(request.method === 'HEAD' ? null : page, {
    status, headers:{...headers,'Content-Type':'text/html; charset=utf-8'}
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
  const page = ADMIN_LOGIN.replace('STATUS_MESSAGE',message)
    .replace('ALIAS_STAGE',stage==='alias'?'':'hidden')
    .replace('SEND_STAGE',stage==='send'?'':'hidden')
    .replace('VERIFY_STAGE',stage==='verify'?'':'hidden')
    .replace('ALIAS_VALUE',alias);
  return new Response(request.method==='HEAD'?null:page,{status,headers:{...headers,'Content-Type':'text/html; charset=utf-8',...(nonce?{'Set-Cookie':setCookie(challengeCookie,nonce,600)}:{})}});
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
async function rateLimit(env,request,scope,limit,now) {
  const key=await adminDigest(env,'throttle:'+scope,clientIp(request)||'unknown');
  const row=await env.DB.prepare('INSERT INTO atlas_admin_throttle(key,attempts,expires) VALUES (?,1,?) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN expires<=? THEN 1 ELSE attempts+1 END, expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END WHERE expires<=? OR attempts<? RETURNING key')
    .bind(key,now+600,now,now,now,limit).first();
  return Boolean(row);
}
async function adminForm(request) {
  if(!request.headers.get('Content-Type')?.startsWith('application/x-www-form-urlencoded') || Number(request.headers.get('Content-Length'))>1024) return null;
  const body=await request.text();
  return body.length<=1024?new URLSearchParams(body):null;
}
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
  const code=(await adminForm(request))?.get('code')||'';
  if(nonce && /^\d{6}$/.test(code)) {
    const row=await env.DB.prepare('UPDATE atlas_admin_challenge_v2 SET attempts=attempts+1 WHERE nonce=? AND expires>? AND attempts<5 RETURNING alias').bind(nonce,now).first();
    if(row && await getAdminUser(env,row.alias)) {
      const digest=await adminDigest(env,nonce,code);
      const token=crypto.randomUUID(), info=connectionInfo(request);
      const [inserted]=await env.DB.batch([
        env.DB.prepare('INSERT INTO atlas_admin_sessions_v2(digest,session_id,alias,signed_in,expires,ip_address,device,location,network) SELECT ?,?,alias,?,?,?,?,?,? FROM atlas_admin_challenge_v2 WHERE nonce=? AND digest=? AND expires>? AND (alias=\'admin\' OR EXISTS(SELECT 1 FROM atlas_admin_users WHERE atlas_admin_users.alias=atlas_admin_challenge_v2.alias))')
          .bind(await hash(token),crypto.randomUUID(),now,now+lifetime,info.ip,info.device,info.location,info.network,nonce,digest,now),
        env.DB.prepare('DELETE FROM atlas_admin_challenge_v2 WHERE nonce=? AND digest=?').bind(nonce,digest)
      ]);
      if(inserted.meta.changes===1) return adminRedirect(token,lifetime);
    }
  }
  return loginPage(request,'Der Code ist falsch, abgelaufen oder nach fünf Versuchen gesperrt.',403,nonce?'verify':'alias');
}
async function purgeSessions(db,now) {
  await db.batch([
    db.prepare('DELETE FROM atlas_logins WHERE signed_in<=?').bind(now-86400),
    db.prepare('DELETE FROM atlas_admin_sessions_v2 WHERE signed_in<=?').bind(now-86400),
    db.prepare('DELETE FROM atlas_admin_challenge_v2 WHERE expires<=?').bind(now),
    db.prepare('DELETE FROM atlas_admin_throttle WHERE expires<=?').bind(now),
    db.prepare('DELETE FROM atlas_admin_sessions WHERE expires<=?').bind(now),
    db.prepare('DELETE FROM atlas_admin_challenge WHERE expires<=?').bind(now)
  ]);
}
async function paused(db) {
  return (await db.prepare('SELECT paused FROM atlas_settings WHERE id=1').first())?.paused === 1;
}
const maintenancePage = "<!doctype html><html lang=\"de\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><title>Klangatlas pausiert</title><style>body{background:#152720;color:#eef3e7;margin:0;min-height:100svh;display:flex;flex-direction:column;font:18px system-ui}main{width:min(480px,calc(100% - 48px));margin:auto}a{color:#c6e4bc}.legal-footer{box-sizing:border-box!important;display:block!important;background:transparent!important;color:#bdccbd!important;border:0!important;width:100%!important;margin:0!important;padding:24px 20px 30px!important;font:13px/1.6 system-ui,sans-serif!important;letter-spacing:normal!important;text-align:center!important}.legal-footer .legal-inner{max-width:1120px;margin:0 auto;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:8px}.legal-footer nav{display:flex;flex-wrap:wrap;justify-content:center;align-items:center;gap:2px 18px;margin:0;padding:0}.legal-footer a,.legal-footer button{font:inherit!important;color:inherit!important;text-decoration:none!important;background:none;border:0;padding:5px 0!important;white-space:normal!important}.legal-footer a:hover,.legal-footer a:focus-visible,.legal-footer button:hover,.legal-footer button:focus-visible{text-decoration:underline!important;color:inherit!important}.legal-footer .legal-inner>span{font-weight:600}.legal-footer .legal-inner{border-top:1px solid #536a5c;padding-top:20px}@media(max-width:540px){.legal-footer{padding:10px 12px 24px!important}.legal-footer nav{gap:2px 14px}}</style></head><body><main><h1>Der Atlas macht Pause</h1><p>Versuch es später noch einmal.</p><p><a href=\"/admin\">Verwaltung</a></p></main><footer class=\"legal-footer\"><div class=\"legal-inner\"><span>Klangatlas · Irish Folk</span><nav aria-label=\"Rechtliche Informationen\"><a href=\"/datenschutz\">Datenschutz</a><a href=\"/impressum\">Impressum &amp; Kontakt</a><a href=\"/hinweise\">Nutzung &amp; Urheberrecht</a></nav></div></footer></body></html>";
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
  const day=new Date(now*1000).toISOString().slice(0,10);
  if(request.method==='GET' && url.pathname==='/admin/data') {
    await purgeSessions(env.DB,now);
    const [settings,views,code,logins]=await env.DB.batch([
      env.DB.prepare('SELECT paused FROM atlas_settings WHERE id=1'),
      env.DB.prepare('SELECT page_views FROM atlas_visits WHERE day=?').bind(day),
      env.DB.prepare('SELECT expires,sent FROM class_access WHERE id=1 AND expires>?').bind(now),
      env.DB.prepare('SELECT l.session_id,l.name,l.ip_address,l.device,l.location,l.network,l.signed_in,l.expires,l.revoked,CASE WHEN l.revoked=0 AND l.expires>? AND (c.session_token=l.code_generation OR l.code_generation=\'owner-atlas\') THEN 1 ELSE 0 END AS active FROM atlas_logins l LEFT JOIN class_access c ON c.id=1 ORDER BY l.signed_in DESC LIMIT 200').bind(now)
    ]);
    const admins=user.owner?(await env.DB.prepare('SELECT alias,email,created FROM atlas_admin_users ORDER BY alias').all()).results:[];
    const adminSessions=(await env.DB.prepare('SELECT session_id,alias,ip_address,device,location,network,signed_in,expires,revoked,CASE WHEN expires>? AND revoked=0 THEN 1 ELSE 0 END AS active FROM atlas_admin_sessions_v2 WHERE (?=1 OR alias=?) ORDER BY signed_in DESC LIMIT 200').bind(now,user.owner?1:0,user.alias).all()).results;
    return Response.json({paused:settings.results[0]?.paused===1,views:views.results[0]?.page_views??0,code:code.results[0]??null,logins:logins.results,me:{alias:user.alias,owner:user.owner,session_id:session.session_id},admins,adminSessions},{headers});
  }
  if(request.method!=='POST') return answer('Anfrage abgelehnt.',403);
  switch(url.pathname) {
    case '/admin/pause':
    case '/admin/resume':
      await env.DB.prepare('INSERT INTO atlas_settings VALUES (1,?) ON CONFLICT(id) DO UPDATE SET paused=excluded.paused').bind(url.pathname.endsWith('/pause')?1:0).run();
      return answer(url.pathname.endsWith('/pause')?'Atlas pausiert.':'Atlas wieder online.');
    case '/admin/revoke':
      await env.DB.batch([env.DB.prepare('DELETE FROM class_access WHERE id=1'),env.DB.prepare("UPDATE atlas_logins SET revoked=1 WHERE code_generation<>'owner-atlas' AND expires>?").bind(now)]);
      return answer('Klassencode und laufende Klassenanmeldungen wurden deaktiviert.');
    case '/admin/request':
      return requestCode('Verwaltung',env,now);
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
        env.DB.prepare('UPDATE atlas_admin_sessions_v2 SET revoked=1 WHERE alias=?').bind(alias)
      ]);
      return r.meta.changes?answer('Admin-Zugang und Sitzungen entzogen.'):answer('Admin nicht gefunden.',404);
    }
    default:return answer('Nicht gefunden.',404);
  }
}
async function requestCode(name, env, now) {
  if (!validName(name)) return answer('Bitte gib einen gültigen Namen ein.', 400);
  if (!env.RESEND_API_KEY || !env.ATLAS_CLASS_EMAIL || !env.ATLAS_MAIL_FROM) return answer('Der Mailversand ist gerade nicht verfügbar.', 503);
  const bytes = crypto.getRandomValues(new Uint32Array(2));
  const code = String(bytes[0] % 100000).padStart(5,'0') + String(bytes[1] % 100000).padStart(5,'0');
  const token = crypto.randomUUID();
  const expires = now + lifetime;
  const row = await env.DB.prepare(
    'INSERT INTO class_access (id, code_hash, session_token, expires) VALUES (1, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET code_hash=excluded.code_hash, session_token=excluded.session_token, expires=excluded.expires, attempts=0, sent=0 WHERE class_access.expires <= ? RETURNING id'
  ).bind(await hash(code), token, expires, now).first();
  if (!row) return answer('Ein Klassencode wurde bereits angefordert. Frag bei der Verwaltung nach.');
  let response;
  try {
    response = await fetch('https://api.resend.com/emails', {
      method:'POST',
      headers:{Authorization:'Bearer '+env.RESEND_API_KEY, 'Content-Type':'application/json', 'Idempotency-Key':'klangatlas-'+token},
      body:JSON.stringify({from:env.ATLAS_MAIL_FROM, to:[env.ATLAS_CLASS_EMAIL],subject:'Klassencode für den Klangatlas',text:name+' hat einen Klassencode angefordert.\n\nCode: '+code+'\n\nEr gilt 30 Minuten ab Anforderung für die ganze Klasse.'}),
      signal:AbortSignal.timeout(10000)
    });
  } catch {
    return answer('Der Mailversand konnte nicht bestätigt werden. Frag bei der Verwaltung nach.',503);
  }
  if (!response.ok) {
    if ([400,401,403,422].includes(response.status)) {
      await env.DB.prepare('DELETE FROM class_access WHERE id=1 AND session_token=?').bind(token).run();
    }
    return answer('Der Maildienst hat den Versand nicht bestätigt. Gib der Verwaltung Bescheid.',503);
  }
  await env.DB.prepare('UPDATE class_access SET sent=1 WHERE id=1 AND session_token=?').bind(token).run();
  return answer('Der Klassencode wurde an die Verwaltung gesendet.');
}
async function verifyOwner(code, request, env, now) {
  const limit = await env.DB.prepare(
    'INSERT INTO atlas_owner_limit VALUES (1,1,?) ON CONFLICT(id) DO UPDATE SET attempts=CASE WHEN expires<=? THEN 1 ELSE attempts+1 END, expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END WHERE expires<=? OR attempts<8 RETURNING id'
  ).bind(now+900, now, now, now).first();
  if (!limit) return answer('Zu viele Versuche. Bitte warte bis zu 15 Minuten.',429);
  if (!env.ATLAS_OWNER_CODE || code !== env.ATLAS_OWNER_CODE) return answer('Der Zugangscode ist falsch.',403);
  return createSession({session_token:'owner-atlas', expires:now+lifetime}, 'admin', request, env, now);
}
async function verify(code, name, request, env, now) {
  if (!validName(name)) return answer('Bitte gib zuerst deinen Namen ein.',400);
  if (name.toLowerCase() === 'admin' && /^\d{4}$/.test(code)) return verifyOwner(code,request,env,now);
  if (!/^\d{10}$/.test(code)) return answer('Bitte gib den zehnstelligen Klassencode ein.',400);
  const row = await env.DB.prepare(
    'UPDATE class_access SET attempts=attempts+CASE WHEN code_hash=? THEN 0 ELSE 1 END WHERE id=1 AND expires>? AND attempts<500 RETURNING code_hash,session_token,expires'
  ).bind(await hash(code), now).first();
  if (!row || row.code_hash !== await hash(code)) return answer('Der Code ist falsch, abgelaufen oder vorübergehend gesperrt.',403);
  return createSession(row,name,request,env,now);
}
async function createSession(row, name, request, env, now) {
  const session = crypto.randomUUID(), info=connectionInfo(request);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM atlas_logins WHERE signed_in <= ?').bind(now-86400),
    env.DB.prepare('INSERT INTO atlas_logins (token, code_generation, name, signed_in, expires, ip_address, session_id, device, location, network) VALUES (?,?,?,?,?,?,?,?,?,?)')
      .bind(await hash(session),row.session_token,name,now,row.expires,info.ip,crypto.randomUUID(),info.device,info.location,info.network)
  ]);
  const cookie = cookieName+'='+session+'; Path=/; Secure; HttpOnly; SameSite=Lax; Max-Age='+(row.expires-now);
  return Response.json({open:true},{headers:{...headers,'Set-Cookie':cookie}});
}
function file(request, asset) {
  if (!asset) return new Response('Nicht gefunden',{status:404,headers});
  const [type, base64] = asset;
  const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
  const resultHeaders = {...headers,'Content-Type':type,'Accept-Ranges':'bytes','Content-Length':bytes.length};
  const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.get('Range') || '');
  if (!range) return new Response(request.method==='HEAD'?null:bytes,{headers:resultHeaders});
  const start = Number(range[1]), end = range[2] ? Math.min(Number(range[2]),bytes.length-1) : bytes.length-1;
  if (start>end) return new Response(null,{status:416,headers:{...headers,'Content-Range':'bytes */'+bytes.length}});
  return new Response(request.method==='HEAD'?null:bytes.slice(start,end+1),{status:206,headers:{...resultHeaders,'Content-Length':end-start+1,'Content-Range':'bytes '+start+'-'+end+'/'+bytes.length}});
}
export default {
  async scheduled(event,env,ctx) {ctx.waitUntil(purgeSessions(env.DB,Math.floor(Date.now()/1000)));},
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      const now = Math.floor(Date.now()/1000);
      if (['GET','HEAD'].includes(request.method) && ['/datenschutz','/impressum','/hinweise'].includes(url.pathname)) return serveLegal(url.pathname,request,env);
      if (url.pathname==='/admin' || url.pathname.startsWith('/admin/')) return await admin(request,url,env,now);
      if (await paused(env.DB)) {
        return request.method==='GET' && url.pathname==='/' ? html(maintenancePage,request,503) : answer('Der Atlas ist pausiert.',503);
      }
      if (request.method==='GET' && url.pathname==='/') {
        const day = new Date(now*1000).toISOString().slice(0,10);
        await env.DB.prepare('INSERT INTO atlas_visits VALUES (?,1) ON CONFLICT(day) DO UPDATE SET page_views=page_views+1').bind(day).run();
      }
      if (request.method==='POST'  && ['/access/request','/access/verify'].includes(url.pathname)) {
        if (request.headers.get('Origin')!==url.origin) return answer('Anfrage abgelehnt.',403);
        if (!request.headers.get('Content-Type')?.startsWith('application/x-www-form-urlencoded')) return answer('Ungültiges Formular.',415);
        const length = Number(request.headers.get('Content-Length'));
        if (!length || length>2048) return answer('Ungültiges Formular.',400);
        const input = new URLSearchParams(await request.text());
        return await (url.pathname==='/access/request'
          ? requestCode(input.get('name')?.trim(),env,now)
          : verify(input.get('code')?.trim()||'',input.get('name')?.trim(),request,env,now));
      }
      if (!['GET','HEAD'].includes(request.method)) return answer('Anfrage abgelehnt.',405);
      const token = request.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-atlas=([0-9a-f-]{36})(?:;|$)/)?.[1];
      if (token) {
        const access = await env.DB.prepare('SELECT l.token FROM atlas_logins l LEFT JOIN class_access c ON c.id=1 WHERE l.token=? AND l.expires>? AND l.revoked=0 AND (c.session_token=l.code_generation OR l.code_generation=\'owner-atlas\')').bind(await hash(token),now).first();
        if (access) return file(request,assets[url.pathname==='/'?'/index.html':url.pathname]);
      }
      if (url.pathname!=='/' && url.pathname!=='/index.html') return answer('Klassencode erforderlich.',401);
      return new Response(request.method==='HEAD'?null:lockedPage,{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
    } catch {
      return answer('Der Zugang ist vorübergehend nicht verfügbar.',503);
    }
  }
};
