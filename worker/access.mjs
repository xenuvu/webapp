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
function validName(name) {
  return name && name.length <= 80 && !/[\u0000-\u001f]/.test(name);
}
function html(page, request, status = 200) {
  return new Response(request.method === 'HEAD' ? null : page, {
    status, headers:{...headers,'Content-Type':'text/html; charset=utf-8'}
  });
}
function sessionToken(request) {
  return request.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-atlas=([0-9a-f-]{36})(?:;|$)/)?.[1];
}

async function isAdmin(request, db, now) {
  const token = sessionToken(request);
  if (!token) return false;
  const session = await db.prepare(
    "SELECT token FROM atlas_logins WHERE token=? AND expires>? AND code_generation='admin-atlas'"
  ).bind(await hash(token), now).first();
  return Boolean(session);
}
async function paused(db) {
  return (await db.prepare('SELECT paused FROM atlas_settings WHERE id=1').first())?.paused === 1;
}
const maintenancePage = '<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Klangatlas pausiert</title><style>body{background:#152720;color:#eef3e7;margin:12vh auto;padding:24px;max-width:480px;font:18px system-ui}a{color:#c6e4bc}</style><h1>Der Atlas macht Pause</h1><p>Versuch es später noch einmal.</p><a href="/admin">Verwaltung</a></html>';
const adminLoginPage = "<!doctype html>\n<html lang=\"de\">\n<meta charset=\"utf-8\">\n<meta name=\"viewport\" content=\"width=device-width,initial-scale=1\">\n<title>Klangatlas · Verwaltung</title>\n<h1>Klangatlas verwalten</h1>\n<form action=\"/admin/login\" method=\"post\">\n  <label for=\"code\">Verwaltungscode</label>\n  <input id=\"code\" name=\"code\" type=\"password\" maxlength=\"128\" required>\n  <button>Anmelden</button>\n</form>\n<p><a href=\"/\">Zum Atlas</a></p>\n</html>";

async function admin(request, url, env, now) {
  if (request.method === 'POST' && url.pathname === '/admin/login') {
    if (request.headers.get('Origin') !== url.origin) return answer('Anfrage abgelehnt.',403);
    if (!request.headers.get('Content-Type')?.startsWith('application/x-www-form-urlencoded')) return answer('Ungültiges Formular.',415);
    const length = Number(request.headers.get('Content-Length'));
    if (!length || length > 2048) return answer('Ungültiges Formular.',400);
    if (!env.ATLAS_ADMIN_CODE || env.ATLAS_ADMIN_CODE.length < 20) return answer('Die Verwaltung ist noch nicht eingerichtet.',503);
    if (!await allowOwnerAttempt(env.DB, now)) return answer('Zu viele Versuche. Bitte warte bis zu 15 Minuten.',429);

    const code = new URLSearchParams(await request.text()).get('code') || '';
    if (await hash(code) !== await hash(env.ATLAS_ADMIN_CODE)) return answer('Der Verwaltungscode ist falsch.',403);

    const session = await createSession({session_token:'admin-atlas', expires:now+lifetime}, 'admin', clientIp(request), env, now);
    return new Response(null,{status:303,headers:{...headers,Location:'/admin','Set-Cookie':session.headers.get('Set-Cookie')}});
  }
  if (!await isAdmin(request, env.DB, now)) {
    if (url.pathname !== '/admin' || request.method !== 'GET') return answer('Kein Zugriff.',403);
    return html(adminLoginPage, request, 403);
  }
  if (request.method === 'GET' && url.pathname === '/admin') return html(ADMIN_PAGE, request);
  const day = new Date(now*1000).toISOString().slice(0,10);
  if (request.method === 'GET' && url.pathname === '/admin/data') {
    await env.DB.prepare('DELETE FROM atlas_logins WHERE signed_in <= ?').bind(now-86400).run();
    const [settings, views, code, logins] = await env.DB.batch([
      env.DB.prepare('SELECT paused FROM atlas_settings WHERE id=1'),
      env.DB.prepare('SELECT page_views FROM atlas_visits WHERE day=?').bind(day),
      env.DB.prepare('SELECT expires,sent FROM class_access WHERE id=1 AND expires>?').bind(now),
      env.DB.prepare('SELECT l.name,l.ip_address,l.signed_in,CASE WHEN l.expires>? AND (c.session_token=l.code_generation OR l.code_generation IN (\'owner-atlas\',\'admin-atlas\')) THEN 1 ELSE 0 END AS active FROM atlas_logins l LEFT JOIN class_access c ON c.id=1 ORDER BY l.signed_in DESC LIMIT 200').bind(now)
    ]);
    return Response.json({paused:settings.results[0]?.paused===1, views:views.results[0]?.page_views??0, code:code.results[0]??null, logins:logins.results},{headers});
  }
  if (request.method !== 'POST' || request.headers.get('Origin') !== url.origin) return answer('Anfrage abgelehnt.',403);
  switch (url.pathname) {
    case '/admin/pause':
    case '/admin/resume':
      await env.DB.prepare('INSERT INTO atlas_settings VALUES (1,?) ON CONFLICT(id) DO UPDATE SET paused=excluded.paused').bind(url.pathname.endsWith('/pause')?1:0).run();
      return answer(url.pathname.endsWith('/pause')?'Atlas pausiert.':'Atlas wieder online.');
    case '/admin/revoke':
      await env.DB.prepare('DELETE FROM class_access WHERE id=1').run();
      return answer('Code und laufende Anmeldungen wurden deaktiviert.');
    case '/admin/request':
      return requestCode('Jakob (Verwaltung)',env,now);
    default:
      return answer('Nicht gefunden.',404);
  }
}
async function requestCode(name, env, now) {
  if (!validName(name)) return answer('Bitte gib einen gültigen Namen ein.', 400);
  if (!env.RESEND_API_KEY) return answer('Der Mailversand ist gerade nicht verfügbar.', 503);
  const bytes = crypto.getRandomValues(new Uint32Array(2));
  const code = String(bytes[0] % 100000).padStart(5,'0') + String(bytes[1] % 100000).padStart(5,'0');
  const token = crypto.randomUUID();
  const expires = now + lifetime;
  const row = await env.DB.prepare(
    'INSERT INTO class_access (id, code_hash, session_token, expires) VALUES (1, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET code_hash=excluded.code_hash, session_token=excluded.session_token, expires=excluded.expires, attempts=0, sent=0 WHERE class_access.expires <= ? RETURNING id'
  ).bind(await hash(code), token, expires, now).first();
  if (!row) return answer('Ein Klassencode wurde bereits angefordert. Frag bei Jakob nach.');
  let response;
  try {
    response = await fetch('https://api.resend.com/emails', {
      method:'POST',
      headers:{Authorization:'Bearer '+env.RESEND_API_KEY, 'Content-Type':'application/json', 'Idempotency-Key':'klangatlas-'+token},
      body:JSON.stringify({from:'Klangatlas <atlas@srjakob.com>', to:['jakob@srjakob.com'],subject:'Klassencode für den Klangatlas',text:name+' hat einen Klassencode angefordert.\n\nCode: '+code+'\n\nEr gilt 30 Minuten ab Anforderung für die ganze Klasse.'}),
      signal:AbortSignal.timeout(10000)
    });
  } catch {
    return answer('Der Mailversand konnte nicht bestätigt werden. Frag bei Jakob nach.',503);
  }
  if (!response.ok) {
    if ([400,401,403,422].includes(response.status)) {
      await env.DB.prepare('DELETE FROM class_access WHERE id=1 AND session_token=?').bind(token).run();
    }
    return answer('Der Maildienst hat den Versand nicht bestätigt. Gib Jakob Bescheid.',503);
  }
  await env.DB.prepare('UPDATE class_access SET sent=1 WHERE id=1 AND session_token=?').bind(token).run();
  return answer('Der Klassencode wurde an Jakob gesendet.');
}
async function allowOwnerAttempt(db, now) {
  return db.prepare(
    'INSERT INTO atlas_owner_limit VALUES (1,1,?) ON CONFLICT(id) DO UPDATE SET attempts=CASE WHEN expires<=? THEN 1 ELSE attempts+1 END, expires=CASE WHEN expires<=? THEN excluded.expires ELSE expires END WHERE expires<=? OR attempts<8 RETURNING id'
  ).bind(now+900, now, now, now).first();
}
async function verifyOwner(code, ipAddress, env, now) {
  if (!await allowOwnerAttempt(env.DB, now)) return answer('Zu viele Versuche. Bitte warte bis zu 15 Minuten.',429);
  if (!env.ATLAS_OWNER_CODE || code !== env.ATLAS_OWNER_CODE) return answer('Der Zugangscode ist falsch.',403);
  return createSession({session_token:'owner-atlas', expires:now+lifetime}, 'admin', ipAddress, env, now);
}
async function verify(code, name, ipAddress, env, now) {
  if (!validName(name)) return answer('Bitte gib zuerst deinen Namen ein.',400);
  if (name.toLowerCase() === 'admin' && /^\d{4}$/.test(code)) return verifyOwner(code,ipAddress,env,now);
  if (!/^\d{10}$/.test(code)) return answer('Bitte gib den zehnstelligen Klassencode ein.',400);
  const row = await env.DB.prepare(
    'UPDATE class_access SET attempts=attempts+CASE WHEN code_hash=? THEN 0 ELSE 1 END WHERE id=1 AND expires>? AND attempts<500 RETURNING code_hash,session_token,expires'
  ).bind(await hash(code), now).first();
  if (!row || row.code_hash !== await hash(code)) return answer('Der Code ist falsch, abgelaufen oder vorübergehend gesperrt.',403);
  return createSession(row,name,ipAddress,env,now);
}
async function createSession(row, name, ipAddress, env, now) {
  const session = crypto.randomUUID();
  await env.DB.batch([
    env.DB.prepare('DELETE FROM atlas_logins WHERE signed_in <= ?').bind(now-86400),
    env.DB.prepare('INSERT INTO atlas_logins (token, code_generation, name, signed_in, expires, ip_address) VALUES (?,?,?,?,?,?)')
      .bind(await hash(session),row.session_token,name,now,row.expires,ipAddress)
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
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      const now = Math.floor(Date.now()/1000);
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
          : verify(input.get('code')?.trim()||'',input.get('name')?.trim(),clientIp(request),env,now));
      }
      if (!['GET','HEAD'].includes(request.method)) return answer('Anfrage abgelehnt.',405);
      const token = sessionToken(request);
      if (token) {
        const access = await env.DB.prepare('SELECT l.token FROM atlas_logins l LEFT JOIN class_access c ON c.id=1 WHERE l.token=? AND l.expires>? AND (c.session_token=l.code_generation OR l.code_generation IN (\'owner-atlas\',\'admin-atlas\'))').bind(await hash(token),now).first();
        if (access) return file(request,assets[url.pathname==='/'?'/index.html':url.pathname]);
      }
      if (url.pathname!=='/' && url.pathname!=='/index.html') return answer('Klassencode erforderlich.',401);
      return new Response(request.method==='HEAD'?null:lockedPage,{headers:{...headers,'Content-Type':'text/html; charset=utf-8'}});
    } catch {
      return answer('Der Zugang ist vorübergehend nicht verfügbar.',503);
    }
  }
};
