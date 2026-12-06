const lifetime = 30 * 60;
const cookieName = '__Host-atlas';
const lockedPage = LOCKED_PAGE;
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
function coarseRegion(cf) {
  function coordinate(value, limit) {
    if ((typeof value!=='string'&&typeof value!=='number') || String(value).trim()==='') return null;
    const number=Number(value);
    return Number.isFinite(number)&&Math.abs(number)<=limit?Math.round(number*2)/2:null;
  }
  const geoLat=coordinate(cf.latitude,90),geoLon=coordinate(cf.longitude,180);
  return cf.city && geoLat!==null && geoLon!==null ? {geoLat,geoLon} : {geoLat:null,geoLon:null};
}
function connectionInfo(request) {
  const ua = (request.headers.get('User-Agent') || '').slice(0,500);
  const os = /iPad|iPhone|iPod/.test(ua) ? 'iOS/iPadOS' : /Android/.test(ua) ? 'Android' : /Windows/.test(ua) ? 'Windows' : /Macintosh|Mac OS X/.test(ua) ? 'macOS' : /Linux/.test(ua) ? 'Linux' : 'Unbekannt';
  const browser = /Edg(?:A|iOS)?\//.test(ua) ? 'Edge' : /OPR\//.test(ua) ? 'Opera' : /Firefox|FxiOS/.test(ua) ? 'Firefox' : /Chrome|CriOS/.test(ua) ? 'Chrome' : /Safari/.test(ua) ? 'Safari' : 'Unbekannt';
  const type = /iPad|Tablet/.test(ua) || (/Android/.test(ua) && !/Mobile/.test(ua)) ? 'Tablet' : /Mobile|iPhone|iPod/.test(ua) ? 'Mobilgerät' : ua ? 'Computer / anderes Gerät' : 'Unbekannt';
  const cf = request.cf || {};
  const clean = v => typeof v === 'string' ? v.slice(0,100) : '';
  return {...coarseRegion(cf),ip:clientIp(request),device:[type,os,browser].join(' · '),location:[cf.city,cf.region,cf.country].map(clean).filter(Boolean).join(', ') || null,network:[Number.isInteger(cf.asn) ? 'AS'+cf.asn : '',clean(cf.asOrganization)].filter(Boolean).join(' · ') || null};
}
function validName(name) {
  return name && name.length <= 80 && !/[\u0000-\u001f]/.test(name);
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
      const token=crypto.randomUUID(), info=connectionInfo(request);
      const [inserted]=await env.DB.batch([
        env.DB.prepare('INSERT INTO atlas_admin_sessions_v2(digest,session_id,alias,signed_in,expires,ip_address,device,location,network,geo_lat,geo_lon) SELECT ?,?,alias,?,?,?,?,?,?,?,? FROM atlas_admin_challenge_v2 WHERE nonce=? AND digest=? AND expires>? AND (alias=\'admin\' OR EXISTS(SELECT 1 FROM atlas_admin_users WHERE atlas_admin_users.alias=atlas_admin_challenge_v2.alias))')
          .bind(await hash(token),crypto.randomUUID(),now,now+lifetime,info.ip,info.device,info.location,info.network,info.geoLat,info.geoLon,nonce,digest,now),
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
    db.prepare('UPDATE class_access SET sealed_code=NULL WHERE expires<=? AND sealed_code IS NOT NULL').bind(now),
    db.prepare('DELETE FROM atlas_admin_challenge_v2 WHERE expires<=?').bind(now),
    db.prepare('DELETE FROM atlas_admin_throttle WHERE expires<=?').bind(now),
    db.prepare('DELETE FROM atlas_admin_sessions WHERE expires<=?').bind(now),
    db.prepare('DELETE FROM atlas_admin_challenge WHERE expires<=?').bind(now)
  ]);
}
async function paused(db) {
  return (await db.prepare('SELECT paused FROM atlas_settings WHERE id=1').first())?.paused === 1;
}
const maintenancePage = "<!doctype html>\n<html lang=\"en\"><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width,initial-scale=1\"><meta name=\"theme-color\" content=\"#050505\"><title>On pause · Klangatlas</title>\n<style>\n*{box-sizing:border-box}\n:root{color-scheme:dark;font:16px/1.6 system-ui,-apple-system,BlinkMacSystemFont,\"Segoe UI\",sans-serif;color:#f1f6ef;background:#101e1a}\nbody{margin:0;min-height:100vh;min-height:100svh;display:flex;flex-direction:column;isolation:isolate;position:relative}\nbody::before,body::after{content:\"\";position:fixed;inset:0;z-index:-1;pointer-events:none}\nbody::before{background:radial-gradient(ellipse at 18% 15%,#4c866a50,transparent 58%),radial-gradient(ellipse at 88% 76%,#899d5433,transparent 58%),radial-gradient(ellipse at 48% 100%,#2d8e8033,transparent 62%);animation:drift 24s ease-in-out infinite alternate}\nbody::after{background:radial-gradient(ellipse at 65% 0%,#d1e4b319,transparent 60%);animation:glow 16s ease-in-out infinite alternate}\n@keyframes drift{from{transform:translate3d(-2%,0,0) scale(1.05)}to{transform:translate3d(2%,-2%,0) scale(1.15)}}\n@keyframes glow{from{opacity:.45}to{opacity:1}}\n.top{display:flex;align-items:center;justify-content:center;gap:10px;padding:clamp(22px,5vh,42px) 20px 10px;color:#c5d5c8;letter-spacing:.16em;font-size:11px;font-weight:650;text-transform:uppercase}\n.top svg{width:24px;height:24px;color:#d4e5be}\nmain{width:min(100%,620px);flex:1;display:grid;place-items:center;margin:auto;padding:30px 20px}\n.card{width:100%;position:relative;overflow:hidden;text-align:center;padding:clamp(28px,6vw,54px);border:1px solid #e3f2d627;border-radius:32px;background:linear-gradient(145deg,#e4f4dc13,#e4f4dc05 70%),#172c2470;box-shadow:inset 0 1px 0 #ffffff20,0 30px 100px #0005;backdrop-filter:blur(20px);-webkit-backdrop-filter:blur(20px);animation:enter .75s cubic-bezier(.16,1,.3,1) both}\n@keyframes enter{from{opacity:0;transform:translateY(12px) scale(.98)}to{opacity:1;transform:none}}\n.orbit{display:grid;place-items:center;width:108px;height:108px;margin:0 auto 26px;position:relative;border:1px solid #cde7bc22;border-radius:50%;background:#c9e6bf06}\n.orbit::before{content:\"\";position:absolute;inset:-1px;border-radius:50%;border:1px solid transparent;border-top-color:#c8e4ae99;border-right-color:#c8e4ae33;animation:orbit 12s linear infinite}\n@keyframes orbit{to{transform:rotate(360deg)}}\n.mark{width:70px;height:70px;display:grid;place-items:center;border:1px solid #e3f2d878;border-radius:23px;background:linear-gradient(150deg,#d9ebbf,#8eaa85);color:#16291f;box-shadow:inset 0 1px 0 #fff8,0 10px 38px #99ce9030}\n.mark svg{width:34px;height:34px}\n.status{display:inline-flex;align-items:center;gap:8px;color:#d7e5cb;background:#d7e5cb0b;border:1px solid #d7e5cb29;border-radius:30px;padding:5px 12px;font-size:11px;font-weight:650;letter-spacing:.1em;text-transform:uppercase}\n.dot{width:7px;height:7px;border-radius:50%;background:#e2c38a;box-shadow:0 0 10px #e2c38a70;animation:pulse 3s ease-in-out infinite}\n@keyframes pulse{50%{box-shadow:0 0 0 5px #e2c38a12}}\nh1{font-size:clamp(34px,7vw,55px);line-height:1.06;font-weight:680;letter-spacing:-.055em;margin:19px 0 16px;text-wrap:balance}\np{margin:0 auto;max-width:36ch;color:#c0d0c3;font-size:15px;line-height:1.7;text-wrap:pretty}\n.actions{display:flex;flex-wrap:wrap;justify-content:center;gap:10px;margin-top:30px}\n.action{display:inline-flex;align-items:center;justify-content:center;gap:9px;min-height:49px;padding:12px 19px;border-radius:14px;text-decoration:none;font-size:14px;font-weight:650;position:relative;overflow:hidden;isolation:isolate;transition:transform .23s,box-shadow .23s,border-color .23s}\n.action svg{width:17px;height:17px;flex:none}\n.action::before{content:\"\";position:absolute;inset:0;z-index:-1;pointer-events:none;background:linear-gradient(115deg,transparent 20%,#ffffff66 48%,transparent 80%);transform:translateX(-120%);transition:transform .65s}\n.action:hover::before,.action:focus-visible::before{transform:translateX(120%)}\n.action:hover{transform:translateY(-2px)}\n.action:active{transform:scale(.97)}\n.primary{color:#15271c;background:linear-gradient(160deg,#f0f8e3,#b9d1a2);border:1px solid #f1f8e6ae;box-shadow:inset 0 1px 0 #fff,0 6px 24px #a0cb8530}\n.primary:hover{box-shadow:inset 0 1px 0 #fff,0 10px 32px #a0cb8550}\n.secondary{color:#d7e5d7;background:linear-gradient(160deg,#ffffff13,#ffffff05);border:1px solid #d5e8d42b;box-shadow:inset 0 1px 0 #ffffff15}\n.secondary:hover{border-color:#d5e8d47a}\n:focus-visible{outline:2px solid #e2efc9;outline-offset:4px}\n.legal-footer{padding:16px 20px 26px;color:#a4b8aa;text-align:center;font-size:12px}\n.legal-inner{max-width:1120px;margin:auto;border-top:1px solid #d8e9d51c;padding-top:18px;display:grid;gap:7px;justify-items:center}\n.legal-inner>span{font-weight:600}\n.legal-footer nav{display:flex;flex-wrap:wrap;justify-content:center;gap:6px 18px}\n.legal-footer a{color:inherit;text-decoration:none}.legal-footer a:hover{text-decoration:underline;color:#fff}\n@media(max-width:420px){main{padding:22px 16px}.card{border-radius:26px;padding:30px 20px}.actions{flex-direction:column}.action{width:100%}.orbit{width:94px;height:94px}.mark{width:62px;height:62px}}\n@media(prefers-reduced-motion:reduce){*,*::before,*::after{animation:none!important;transition:none!important}}\n\n/* Xenuvu — monochrome identity, live CSS objects */\n.xv-micro{font:500 10px/1.5 ui-monospace,SFMono-Regular,Consolas,monospace!important;letter-spacing:.16em;text-transform:uppercase;color:var(--xv-muted,#a5a5a5)!important;margin:0 0 12px}\n.xv-orb{display:block;position:relative;flex:none;aspect-ratio:1;border-radius:50%;isolation:isolate;overflow:hidden;background:radial-gradient(circle at 30% 23%,#ffffff18,transparent 58%)}\n.xv-orb::before,.xv-orb::after{content:\"\";position:absolute;inset:0;border-radius:50%;pointer-events:none}\n.xv-orb::before{background:radial-gradient(circle,#f4f4f0 1.15px,transparent 1.65px) 0 0/5px 5px;mask-image:radial-gradient(ellipse at 25% 23%,#000 0%,#000 24%,#000b 43%,#0005 62%,transparent 86%);-webkit-mask-image:radial-gradient(ellipse at 25% 23%,#000 0%,#000 24%,#000b 43%,#0005 62%,transparent 86%)}\n.xv-orb::after{background:radial-gradient(circle,#ddd .7px,transparent 1.2px) 2px 2px/5px 5px;mask-image:radial-gradient(ellipse at 21% 20%,#000 0%,#000b 28%,transparent 61%);-webkit-mask-image:radial-gradient(ellipse at 21% 20%,#000 0%,#000b 28%,transparent 61%)}\n.xv-orb:hover::before{transform:rotate(12deg) scale(1.07)}\n.xv-orb::before{transition:transform 1.4s cubic-bezier(.16,1,.3,1)}\n.xv-footer.legal-footer{box-sizing:border-box!important;display:block!important;background:#050505!important;border-top:1px solid #272727!important;color:#aaa!important;padding:0!important;margin:0!important;text-align:left!important;width:100%!important;overflow:hidden}\n.xv-footer-inner{width:min(92%,1440px);margin:0 auto;padding:clamp(34px,6vw,90px) 0 0}\n.xv-footer-head{display:grid;grid-template-columns:1.35fr 1fr;gap:clamp(24px,6vw,90px);align-items:start}\n.xv-footer-title{font:500 clamp(23px,3vw,42px)/1.13 system-ui,sans-serif!important;letter-spacing:-.05em;color:#f1f1ee!important;margin:0}\n.xv-footer-links{display:grid;grid-template-columns:1fr 1.25fr;gap:22px}\n.xv-footer-links a,.xv-footer-links button{display:block!important;text-align:left!important;line-height:1.6!important;margin:5px 0!important;padding:0!important;border:0!important;background:none!important;box-shadow:none!important;border-radius:0!important;color:#b9b9b9!important;text-decoration:none!important;font:400 13px/1.7 system-ui,sans-serif!important;width:auto!important;min-height:0!important}\n.xv-footer-links a:hover,.xv-footer-links button:hover{color:#fff!important;text-decoration:underline!important;transform:none!important}\n.xv-footer-meta{display:flex;justify-content:space-between;align-items:center;gap:12px;margin:clamp(35px,6vw,90px) 0 20px;font:500 10px/1.5 ui-monospace,monospace;letter-spacing:.14em;color:#999}\n.xv-footer-meta a{color:#bbb!important;text-decoration:none!important;font:inherit!important}\n.xv-wordmark{display:flex;align-items:center;gap:3%;width:100%;padding-bottom:clamp(14px,2vw,28px);user-select:none;line-height:.85}\n.xv-wordmark .xv-orb{width:24%;max-width:330px}\n.xv-wordmark>span:last-child{font:650 clamp(56px,17vw,270px)/.86 system-ui,-apple-system,Arial,sans-serif;letter-spacing:-.095em;white-space:nowrap;display:block;color:#f3f3ef;background:radial-gradient(circle,#f5f5ef 1.3px,transparent 1.65px) 0 0/4.5px 4.5px;-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent;mask-image:linear-gradient(#000 12%,#000 56%,#0009 88%,#0004);-webkit-mask-image:linear-gradient(#000 12%,#000 56%,#0009 88%,#0004);transition:background-position 1s,opacity .6s}\n.xv-wordmark:hover>span:last-child{background-position:4px 6px;opacity:.82}\n.xv-qr-cta{position:relative;isolation:isolate;display:inline-flex!important;align-items:center;gap:12px;padding:8px 17px 8px 8px!important;max-width:100%;border:1px solid #555!important;border-radius:999px!important;color:#f6f6f6!important;background:linear-gradient(145deg,#191919,#080808 70%)!important;text-decoration:none!important;box-shadow:inset 0 1px 0 #ffffff20!important;transition:box-shadow .45s,border-color .45s,transform .3s!important;text-align:left!important;overflow:visible!important;width:auto!important;font:inherit!important}\n.xv-qr-cta::before{content:\"\";position:absolute;inset:-1px;border-radius:inherit;z-index:-1;background:conic-gradient(from 25deg,#8c50ee66,transparent 35%,#28d7e877,transparent 80%,#8c50ee66);filter:blur(11px);opacity:0;pointer-events:none;transition:opacity .4s}\n.xv-qr-cta:hover,.xv-qr-cta:focus-visible{border-color:#9c80ff!important;box-shadow:inset 0 0 14px #9a6cff22,-5px 0 24px #a855f755,5px 0 24px #06b6d455!important;transform:translateY(-2px)}\n.xv-qr-cta:hover::before,.xv-qr-cta:focus-visible::before{opacity:1;animation:xv-hue 4s linear infinite}\n.xv-qr-disc{width:82px;height:82px;display:grid;place-items:center;flex:none;border-radius:50%;background:#fff;box-shadow:0 0 0 1px #ffffff38,inset 0 0 0 4px #f4f4f4;overflow:visible}\n.xv-qr-disc img,.xv-qr-disc svg{width:65px!important;height:65px!important;display:block;image-rendering:pixelated;border-radius:0!important;background:white}\n.xv-qr-text{display:grid;gap:5px;min-width:0}.xv-qr-text strong{font:550 14px/1.3 system-ui,sans-serif;white-space:normal}.xv-qr-text small{font:500 9px/1.3 ui-monospace,monospace;letter-spacing:.12em;color:#aaa}.xv-qr-arrow{font-size:18px;margin-left:4px}\n@keyframes xv-hue{to{filter:blur(11px) hue-rotate(360deg)}}\n@media(max-width:650px){.xv-footer-head{grid-template-columns:1fr;gap:28px}.xv-footer-inner{width:calc(100% - 32px)}.xv-wordmark>span:last-child{font-size:17vw}.xv-wordmark .xv-orb{width:24%}.xv-footer-meta{font-size:9px}.xv-qr-disc{width:70px;height:70px}.xv-qr-disc img,.xv-qr-disc svg{width:57px!important;height:57px!important}}\n@media(prefers-reduced-motion:reduce){.xv-orb::before,.xv-wordmark>span,.xv-qr-cta,.xv-qr-cta::before{animation:none!important;transition:none!important}}\n\n:root{color:#eee;background:#050505;color-scheme:dark}\nbody::before{background:radial-gradient(ellipse at 30% 10%,#ffffff0b,transparent 60%);animation:none}\nbody::after{display:none}\n.card{background:linear-gradient(145deg,#161616,#080808);border-color:#333;box-shadow:0 30px 90px #0008}.top,p{color:#aaa}.mark{background:linear-gradient(150deg,#fff,#bbb);color:#111;box-shadow:0 8px 30px #fff1;border-color:#fff8}.orbit{border-color:#555;background:#ffffff05}.orbit::before{border-top-color:#eee;border-right-color:#999}.primary{background:linear-gradient(150deg,#fff,#ccc);color:#111;border-color:#eee;box-shadow:inset 0 1px 0 #fff}.secondary{border-color:#444;color:#eee}.status{border-color:#444;color:#ddd}.dot{background:#bbb}.top svg{color:#ddd}\n\n/* Refined project footer */\n.xv-footer-inner{padding-top:clamp(28px,4vw,60px)}\n.xv-footer-title{font:550 clamp(21px,2.4vw,32px)/1.2 system-ui,sans-serif!important;letter-spacing:-.045em}\n.xv-footer-head{grid-template-columns:1fr 1fr}.xv-footer-meta{margin:clamp(24px,4vw,60px) 0 16px}\n.xv-wordmark{justify-content:flex-start;gap:3%;max-width:100%;overflow:hidden}\n.xv-wordmark .xv-orb{width:20%;max-width:240px}\n.xv-wordmark>span:last-child{font-size:clamp(48px,15vw,225px)}\n@media(max-width:650px){.xv-footer-head{grid-template-columns:1fr;gap:20px}.xv-wordmark>span:last-child{font-size:15vw}}\n\n\n/* Smooth back-to-top navigation, respecting accessibility settings. */\nhtml{scroll-behavior:smooth}\n@media(prefers-reduced-motion:reduce){html{scroll-behavior:auto!important}}\n\n/* Unified motion: short, restrained transitions; static QR symbols remain readable. */\nbody{isolation:isolate}\n.motion-ambient{position:fixed;inset:0;z-index:-1;overflow:hidden;pointer-events:none;opacity:.62;contain:strict}\n.motion-ambient::before,.motion-ambient::after{content:\"\";position:absolute;pointer-events:none;will-change:transform}\n.motion-ambient::before{width:min(72vw,850px);height:min(72vw,850px);right:-23%;top:-19%;border-radius:50%;background:radial-gradient(circle,#9da6b6 0 .7px,transparent 1.15px) 0 0/7px 7px;mask-image:radial-gradient(ellipse,#0006 0%,#0002 38%,transparent 72%);-webkit-mask-image:radial-gradient(ellipse,#0006 0%,#0002 38%,transparent 72%);transform:translate3d(0,var(--motion-y,0px),0) rotate(var(--motion-angle,0deg));opacity:.3}\n.motion-ambient::after{width:85vw;height:85vw;max-width:1200px;max-height:1200px;left:-42%;bottom:-45%;border-radius:50%;background:repeating-radial-gradient(circle,transparent 0 44px,#aeb3be1b 45px,transparent 46px 90px);mask-image:radial-gradient(ellipse,#000 12%,transparent 70%);-webkit-mask-image:radial-gradient(ellipse,#000 12%,transparent 70%);transform:translate3d(var(--motion-x,0px),var(--motion-back,0px),0) rotate(var(--motion-angle,0deg));opacity:.6}\n[data-theme=light] .motion-ambient{opacity:.42}\n.motion-disclosure-body{min-width:0;display:flow-root}\n.qr-disclosure .qr-frame,.qr-frame img,.qr-frame svg{image-rendering:pixelated}\n.qr-disclosure .qr-frame{transform:none!important;filter:none!important}\n.qr-disclosure summary{transition:background .22s,border-color .25s,box-shadow .3s,scale .18s}\n@media(prefers-reduced-motion:no-preference){\n .motion-ambient::before{animation:ambient-breathe 14s ease-in-out infinite alternate}\n @keyframes ambient-breathe{from{opacity:.22}to{opacity:.42}}\n :where(button:not(.pin):not(.login-map-pin):not(.pixel-city),summary,.action,.explore,.share,.header-actions a,.tabs a,.xv-footer-meta a){transition-property:background-color,border-color,color,box-shadow,opacity,scale;transition-duration:.22s;transition-timing-function:cubic-bezier(.2,.8,.2,1)}\n :where(button:not(:disabled):not(.pin):not(.login-map-pin):not(.pixel-city),summary,.action,.explore,.header-actions a):active{scale:.97}\n .motion-tap{animation:motion-tap .24s cubic-bezier(.2,.8,.2,1)}\n @keyframes motion-tap{0%{scale:1}35%{scale:.975}100%{scale:1}}\n .motion-reveal{transition:opacity .65s cubic-bezier(.16,1,.3,1),translate .65s cubic-bezier(.16,1,.3,1);transition-delay:var(--motion-delay,0ms)}\n .motion-reveal.motion-wait{opacity:.32;translate:0 12px}\n .motion-reveal.motion-wait:focus-within{opacity:1;translate:none}\n .motion-entry{animation:motion-enter .55s cubic-bezier(.16,1,.3,1) both}\n @keyframes motion-enter{from{opacity:0;translate:0 12px}to{opacity:1;translate:none}}\n .motion-legal nav.tabs a{position:relative;padding:7px 12px;border:1px solid transparent;border-radius:8px;transition:background .2s,border-color .2s,color .2s}\n .motion-legal nav.tabs a[aria-current=page]{background:#181818;border-color:#444;color:#fff}\n .motion-legal nav.tabs a:hover{background:#121212;border-color:#333}\n}\n@media(prefers-reduced-motion:reduce){.motion-ambient::before,.motion-ambient::after,.motion-entry,.motion-tap{animation:none!important;transform:none!important}.motion-reveal.motion-wait{opacity:1;translate:none}.motion-reveal{transition:none!important}}\n@media print{.motion-ambient{display:none!important}.motion-reveal,.motion-reveal.motion-wait{opacity:1!important;translate:none!important;transition:none!important}}\n@media(prefers-reduced-motion:no-preference){.card{animation:motion-enter .55s cubic-bezier(.16,1,.3,1) both}}\n\n/* Xenuvu kinetic identity: moving pixel layers inside a fixed spherical silhouette. */\n.xv-wordmark .xv-orb{background:radial-gradient(circle at 35% 30%,#ffffff0d,transparent 70%);isolation:isolate}\n.xv-wordmark .xv-orb::before,.xv-wordmark .xv-orb::after{inset:0;transform-origin:50% 50%;transition:none;will-change:transform,background-position}\n.xv-wordmark .xv-orb::before{background-image:radial-gradient(circle,#f4f4f0 1.15px,transparent 1.65px);background-size:5px 5px;mask-image:radial-gradient(ellipse at 29% 24%,#000 0%,#000 24%,#000b 45%,#0005 64%,transparent 86%);-webkit-mask-image:radial-gradient(ellipse at 29% 24%,#000 0%,#000 24%,#000b 45%,#0005 64%,transparent 86%)}\n.xv-wordmark .xv-orb::after{background-image:radial-gradient(circle,#e6e6e6 .8px,transparent 1.2px);background-size:5px 5px;mask-image:radial-gradient(ellipse at 30% 25%,#000 0%,#0008 33%,transparent 66%);-webkit-mask-image:radial-gradient(ellipse at 30% 25%,#000 0%,#0008 33%,transparent 66%)}\n.xv-wordmark .xv-orb:hover::before{transform:none}\n@media(prefers-reduced-motion:no-preference){\n .xv-wordmark .xv-orb::before{animation:xv-sphere-spin 24s linear infinite}\n .xv-wordmark .xv-orb::after{animation:xv-sphere-pixels 7s linear infinite}\n @keyframes xv-sphere-spin{0%{transform:rotate(0deg);background-position:0 0}50%{background-position:15px 10px}100%{transform:rotate(360deg);background-position:30px 20px}}\n @keyframes xv-sphere-pixels{0%{transform:rotate(0deg);background-position:0 0;opacity:.62}50%{opacity:1}100%{transform:rotate(-360deg);background-position:10px 15px;opacity:.62}}\n}\n@media(prefers-reduced-motion:reduce){.xv-wordmark .xv-orb::before,.xv-wordmark .xv-orb::after{animation:none!important;transform:none!important}}\n\n\n/* Project identity and independent developer signature. */\n.xv-footer-copy .xv-micro{color:#c3a46b!important}\n.xv-footer-meta{align-items:center;margin-top:clamp(24px,4vw,48px)}\n.xv-wordmark{display:flex;justify-content:flex-start;align-items:center;gap:12px;width:auto;padding:0 0 24px;line-height:1.2}\n.xv-wordmark .xv-orb{width:44px;height:44px;max-width:44px;flex:none}\n.xv-wordmark>span:last-child{font:500 14px/1.3 system-ui,sans-serif;letter-spacing:-.02em;color:#d4d4d4;background:none;-webkit-text-fill-color:currentColor;mask-image:none;-webkit-mask-image:none;white-space:normal}\n.xv-wordmark .xv-orb::before,.xv-wordmark .xv-orb::after{background-size:3px 3px}\n.xv-wordmark:hover>span:last-child{opacity:1}\n.xv-wordmark>span:last-child small{display:block;color:#a6a6a6;font:400 10px/1.4 system-ui,sans-serif;letter-spacing:.04em}\n.xv-footer.legal-footer{border-top-color:#c3a46b32!important}\n.card .mark{background:linear-gradient(150deg,#d5e9d4,#8ebf9e);color:#163422}.card .primary{background:#c0dcc4;color:#142c20;border-color:#c0dcc4}.status{border-color:#c3a46b;color:#dfbd82}.dot{background:#dfbd82}\n\n/* Developer signature only — independent of the Klangatlas project identity. */\n.xv-wordmark{gap:12px;padding-bottom:24px;min-height:74px}\n.xv-wordmark .xv-orb{width:50px;height:50px;max-width:50px;background:radial-gradient(circle at 35% 30%,#ffffff0d,transparent 70%)}\n.xv-wordmark .xv-orb::before,.xv-wordmark .xv-orb::after{background-size:2px 2px;background-image:radial-gradient(circle,#fff .48px,transparent .82px)}\n.xv-wordmark .xv-orb.sphere-ready::before,.xv-wordmark .xv-orb.sphere-ready::after{display:none;animation:none!important}\n.xv-pixel-sphere{width:100%;height:100%;display:block;position:relative;z-index:1}\n.xv-wordmark>span.xv-signature-copy{display:grid;gap:3px;opacity:1!important;letter-spacing:normal}\n.xv-wordmark .xv-signature-copy small{font:400 10px/1.3 system-ui,sans-serif;letter-spacing:.065em;color:#aaa}\n.xv-pixel-name{display:inline-block;width:max-content;font:750 27px/.98 system-ui,-apple-system,Arial,sans-serif;letter-spacing:-.07em;color:#eee}\n@supports ((background-clip:text) or (-webkit-background-clip:text)){\n .xv-pixel-name{background-image:radial-gradient(circle,#fff .64px,transparent 1.05px),radial-gradient(circle,#858585 .45px,transparent .85px),linear-gradient(112deg,#888 0%,#fff 25%,#b5b5b5 49%,#fff 70%,#888 100%);background-size:2px 2px,2px 2px,220% 100%;background-position:0 0,1px 1px,0 0;background-blend-mode:screen,normal,normal;-webkit-background-clip:text;background-clip:text;-webkit-text-fill-color:transparent}\n @media(prefers-reduced-motion:no-preference){.xv-pixel-name{animation:xv-name-pixels 5.5s linear infinite}}\n @keyframes xv-name-pixels{0%{background-position:0 0,1px 1px,0% 0}50%{background-position:1px 1px,2px 2px,100% 0}100%{background-position:2px 2px,3px 3px,0% 0}}\n}\n@media(prefers-reduced-motion:reduce){.xv-pixel-name{animation:none!important}}\n\n/* Consistent interaction details and footer rhythm. */\n:where(a,button,summary,input,select):focus-visible{outline:2px solid #a6c9a6;outline-offset:3px}\n.xv-footer-inner{max-width:1180px}.xv-footer-head{gap:clamp(20px,5vw,70px)}.xv-footer-links a,.xv-footer-links button{min-height:32px!important;padding:5px 0!important}\n.xv-footer-meta{padding-top:16px;border-top:1px solid #ffffff16;margin-bottom:12px}\n.xv-wordmark{padding-bottom:26px}\n.qr-disclosure summary{min-height:44px;box-sizing:border-box;align-items:center}\n@media(max-width:650px){.xv-footer-links{gap:12px}.xv-footer-links a,.xv-footer-links button{min-height:40px!important;padding:8px 0!important}.xv-footer-meta{margin-top:24px}}\n.card .primary,.card .secondary{min-height:44px}.card{max-width:calc(100% - 32px)}@media(max-width:650px){.card{padding:24px}}</style><link rel=\"icon\" type=\"image/svg+xml\" href=\"/favicon.svg\"></head>\n<body id=\"top\"><header class=\"top\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M3 12v0m4-4v8m5-13v18m5-13v8m4-4v0\"/></svg>Klangatlas · Irish Folk</header>\n<main><section class=\"card\" aria-labelledby=\"pause-title\"><div class=\"orbit\" aria-hidden=\"true\"><div class=\"mark\"><svg viewBox=\"0 0 24 24\" fill=\"currentColor\"><rect x=\"6\" y=\"4\" width=\"4\" height=\"16\" rx=\"1.5\"/><rect x=\"14\" y=\"4\" width=\"4\" height=\"16\" rx=\"1.5\"/></svg></div></div>\n<span class=\"status\"><span class=\"dot\" aria-hidden=\"true\"></span>Temporarily paused</span>\n<h1 id=\"pause-title\">The atlas is taking a break.</h1><p>Klangatlas is temporarily unavailable. Please check back later.</p>\n<div class=\"actions\"><a class=\"action primary\" href=\"/\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M20 7v5h-5M4 17v-5h5\"/><path d=\"M5.5 8a7 7 0 0 1 11.6-2.2L20 12M4 12l2.9 6.2A7 7 0 0 0 18.5 16\"/></svg>Check again</a><a class=\"action secondary\" href=\"/admin\"><svg viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><rect x=\"5\" y=\"10\" width=\"14\" height=\"11\" rx=\"3\"/><path d=\"M8 10V7a4 4 0 0 1 8 0v3\"/></svg>Admin access</a></div>\n</section></main>\n<footer class=\"legal-footer xv-footer\"><div class=\"xv-footer-inner\"><div class=\"xv-footer-head\"><div class=\"xv-footer-copy\"><p class=\"xv-micro\">MUSIC / HISTORY / GEOGRAPHY</p><p class=\"xv-footer-title\">Klangatlas</p></div><div class=\"xv-footer-links\"><div><p class=\"xv-micro\">EXPLORE</p><a href=\"/\">The atlas</a><a href=\"https://github.com/xenuvu/webapp\" target=\"_blank\" rel=\"noopener noreferrer\">GitHub repository</a></div><div><p class=\"xv-micro\">INFORMATION</p><a href=\"/datenschutz\">Privacy policy</a><a href=\"/impressum\">Legal notice &amp; contact</a><a href=\"/hinweise\">Terms &amp; copyright</a></div></div></div><div class=\"xv-footer-meta\"><span>KLANGATLAS</span><a href=\"#top\">BACK TO TOP ↑</a></div><div class=\"xv-wordmark\" aria-label=\"Developed by xenuvu\"><span class=\"xv-orb\" aria-hidden=\"true\"><canvas class=\"xv-pixel-sphere\" width=\"112\" height=\"112\"></canvas></span><span class=\"xv-signature-copy\"><small>Developed by</small><span class=\"xv-pixel-name\">xenuvu</span></span></div></div></footer>\n<script>\n/* Unified site motion. Enhancements do not intercept navigation or authentication. */\n(()=>{\n  const root=document.documentElement, reduced=matchMedia('(prefers-reduced-motion: reduce)');\n  const background=document.createElement('div');background.className='motion-ambient';background.setAttribute('aria-hidden','true');document.body.prepend(background);\n  let frame=0;\n  function paint(){frame=0;const max=Math.max(1,root.scrollHeight-innerHeight),p=Math.max(0,Math.min(1,scrollY/max));background.style.setProperty('--motion-y',reduced.matches?'0px':(p*180-45)+'px');background.style.setProperty('--motion-x',reduced.matches?'0px':(p*115)+'px');background.style.setProperty('--motion-back',reduced.matches?'0px':(-p*150)+'px');background.style.setProperty('--motion-angle',reduced.matches?'0deg':(p*20)+'deg');}\n  function queue(){if(!frame)frame=requestAnimationFrame(paint)}\n  addEventListener('scroll',queue,{passive:true});addEventListener('resize',queue,{passive:true});paint();\n  const legal=document.body.classList.contains('motion-legal');\n  if(legal)for(const link of document.querySelectorAll('main nav.tabs a'))if(link.getAttribute('href')===location.pathname)link.setAttribute('aria-current','page');\n  const selectors=legal?'main > h1,main > h2,main > p,main > ul,main > ol,.xv-footer-head,.xv-wordmark':'.xv-footer-head,.xv-wordmark';\n  const targets=[...document.querySelectorAll(selectors)].filter(el=>!el.closest('[hidden]'));\n  let observer=null;\n  function reveal(el){el.classList.remove('motion-wait');observer?.unobserve(el);}\n  if(!reduced.matches&&'IntersectionObserver' in window){\n    observer=new IntersectionObserver(entries=>{for(const entry of entries)if(entry.isIntersecting)reveal(entry.target);},{threshold:0,rootMargin:'0px 0px -12px 0px'});\n    for(const el of targets){el.classList.add('motion-reveal');if(el.getBoundingClientRect().top>innerHeight-12){el.classList.add('motion-wait');observer.observe(el);}}\n    document.addEventListener('focusin',e=>{const el=e.target.closest('.motion-wait');if(el)reveal(el);});\n  }\n  const disclosureStates=[];\n  for(const detail of document.querySelectorAll('details.qr-disclosure,details.analytics-values')){\n    const summary=detail.querySelector(':scope > summary');if(!summary)continue;\n    const body=document.createElement('div');body.className='motion-disclosure-body';\n    for(const node of [...detail.childNodes])if(node!==summary)body.append(node);\n    detail.append(body);\n    const state={detail,body,target:detail.open,animation:null};disclosureStates.push(state);\n    function settle(open){const previous=state.animation;state.animation=null;previous?.cancel();state.target=open;detail.open=open;body.style.removeProperty('height');body.style.removeProperty('overflow');body.style.removeProperty('opacity');summary.removeAttribute('aria-expanded');}\n    state.settle=settle;\n    summary.addEventListener('click',event=>{\n      if(reduced.matches||typeof body.animate!=='function')return;\n      event.preventDefault();\n      const open=!state.target,start=detail.open?body.getBoundingClientRect().height:0;\n      const opacity=detail.open?Number(getComputedStyle(body).opacity):0;\n      const previous=state.animation;state.animation=null;previous?.cancel();state.target=open;\n      if(!open&&body.contains(document.activeElement))summary.focus({preventScroll:true});\n      if(open)detail.open=true;\n      body.style.height='auto';const end=open?body.getBoundingClientRect().height:0;\n      body.style.height=start+'px';body.style.overflow='hidden';body.style.opacity=String(opacity);summary.setAttribute('aria-expanded',String(open));\n      // Keep native details open through the entire exit; animate both dimensions explicitly.\n      const animation=body.animate([{height:start+'px',opacity},{height:end+'px',opacity:open?1:0}],{duration:open?420:380,easing:open?'cubic-bezier(.16,1,.3,1)':'cubic-bezier(.4,0,.2,1)',fill:'forwards'});\n      state.animation=animation;animation.onfinish=()=>{if(state.animation===animation)settle(open);};\n      animation.oncancel=()=>{if(state.animation===animation)settle(state.target);};\n    });\n    detail.addEventListener('toggle',()=>{if(!state.animation)state.target=detail.open;});\n  }\n  function resetMotion(){if(reduced.matches){observer?.disconnect();for(const el of targets)reveal(el);for(const state of disclosureStates)state.settle(state.target);}queue();}\n  if(typeof reduced.addEventListener==='function')reduced.addEventListener('change',resetMotion);else reduced.addListener?.(resetMotion);\n  document.addEventListener('click',event=>{\n    if(reduced.matches)return;\n    const control=event.target.closest('button:not(.pin):not(.login-map-pin):not(.pixel-city),summary');\n    if(!control||control.disabled||control.closest('details')&&control.matches('summary'))return;\n    if(control.animate)control.animate([{scale:1},{scale:.975,offset:.35},{scale:1}],{duration:220,easing:'ease-out'});\n  },{passive:true});\n})();\n</script>\n<script>\n/* Xenuvu developer signature — self-contained, no network requests. */\n(()=>{\n const canvases=[...document.querySelectorAll('.xv-pixel-sphere')];\n if(!canvases.length)return;\n const reduced=matchMedia('(prefers-reduced-motion: reduce)'),states=[];\n const count=920, golden=Math.PI*(3-Math.sqrt(5));\n const points=Array.from({length:count},(_,i)=>{const y=1-2*(i+.5)/count,r=Math.sqrt(1-y*y),a=i*golden;return [Math.cos(a)*r,y,Math.sin(a)*r,i];});\n for(const canvas of canvases){\n  const ctx=canvas.getContext('2d');if(!ctx)continue;\n  const state={canvas,ctx,visible:true};states.push(state);canvas.parentElement.classList.add('sphere-ready');\n }\n if(!states.length)return;\n let frame=0,last=0;\n function draw(state,t){\n  const {canvas,ctx}=state,w=canvas.width,h=canvas.height,r=w*.445,cx=w/2,cy=h/2;\n  ctx.clearRect(0,0,w,h);\n  const a=t*.00037,ca=Math.cos(a),sa=Math.sin(a),tilt=.32,ct=Math.cos(tilt),st=Math.sin(tilt);\n  for(const [x,y,z,i] of points){\n   const rx=x*ca+z*sa,rz=z*ca-x*sa,ry=y*ct-rz*st,depth=y*st+rz*ct;\n   if(depth<-.02)continue;\n   const light=Math.max(0,Math.min(1,.48+(-rx*.28-ry*.37+depth*.5)));\n   const wave=.5+.5*Math.sin(i*1.73+t*.002+ry*8);\n   const brightness=.17+light*.64+wave*.15;\n   const size=.85+light*.9+wave*.45;\n   ctx.fillStyle='rgba(244,244,240,'+Math.min(1,brightness).toFixed(3)+')';\n   ctx.fillRect(Math.round(cx+rx*r-size/2),Math.round(cy+ry*r-size/2),size,size);\n  }\n  // Narrow travelling highlight, still formed only from the sphere's points.\n }\n function tick(t){frame=0;if(reduced.matches||document.hidden)return;\n  if(t-last>32){last=t;for(const state of states)if(state.visible)draw(state,t);}\n  if(states.some(s=>s.visible))frame=requestAnimationFrame(tick);\n }\n function resume(){if(frame)cancelAnimationFrame(frame);frame=0;if(reduced.matches){for(const state of states)draw(state,1600);return;}if(!document.hidden&&states.some(s=>s.visible))frame=requestAnimationFrame(tick);}\n for(const state of states)draw(state,1600);\n if('IntersectionObserver' in window){const observer=new IntersectionObserver(entries=>{for(const entry of entries){const state=states.find(s=>s.canvas===entry.target);if(state)state.visible=entry.isIntersecting;}resume();});for(const state of states)observer.observe(state.canvas);}\n document.addEventListener('visibilitychange',resume);\n if(reduced.addEventListener)reduced.addEventListener('change',resume);else reduced.addListener?.(resume);\n resume();\n})();\n</script>\n</body></html>";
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
    const [settings,views,code,logins,history]=await env.DB.batch([
      env.DB.prepare('SELECT paused FROM atlas_settings WHERE id=1'),
      env.DB.prepare('SELECT page_views FROM atlas_visits WHERE day=?').bind(day),
      env.DB.prepare("SELECT expires,sent,CASE WHEN sealed_code IS NOT NULL AND sent=1 AND attempts<100 THEN 1 ELSE 0 END AS revealable FROM class_access WHERE id=1 AND expires>? AND code_hash LIKE 'v2:%'").bind(now),
      env.DB.prepare('SELECT l.session_id,l.name,l.ip_address,l.device,l.location,l.network,l.geo_lat,l.geo_lon,l.signed_in,l.expires,l.revoked,CASE WHEN l.revoked=0 AND l.expires>? AND (c.session_token=l.code_generation OR l.code_generation=\'owner-atlas\') THEN 1 ELSE 0 END AS active FROM atlas_logins l LEFT JOIN class_access c ON c.id=1 ORDER BY l.signed_in DESC LIMIT 200').bind(now),
      env.DB.prepare('SELECT day,page_views FROM atlas_visits WHERE day>=? AND day<=? ORDER BY day').bind(new Date((now-29*86400)*1000).toISOString().slice(0,10),day)
    ]);
    const admins=user.owner?(await env.DB.prepare('SELECT alias,email,created FROM atlas_admin_users ORDER BY alias').all()).results:[];
    const adminSessions=(await env.DB.prepare('SELECT session_id,alias,ip_address,device,location,network,geo_lat,geo_lon,signed_in,expires,revoked,CASE WHEN expires>? AND revoked=0 THEN 1 ELSE 0 END AS active FROM atlas_admin_sessions_v2 WHERE (?=1 OR alias=?) ORDER BY signed_in DESC LIMIT 200').bind(now,user.owner?1:0,user.alias).all()).results;
    return Response.json({paused:settings.results[0]?.paused===1,views:views.results[0]?.page_views??0,analytics:{today:day,days:history.results},code:code.results[0]??null,logins:logins.results,me:{alias:user.alias,owner:user.owner,session_id:session.session_id},admins,adminSessions},{headers});
  }
  if(request.method!=='POST') return answer('Anfrage abgelehnt.',403);
  switch(url.pathname) {
    case '/admin/reveal-code': {
      if(!user.owner) return answer('Nur der Hauptadmin kann den Klassencode anzeigen.',403);
      if((env.ATLAS_OTP_SECRET?.trim().length||0)<32) return answer('Sicherheitskonfiguration fehlt.',503);
      if(!await rateLimit(env,request,'class-reveal',12,now))return answer('Zu viele Anzeigen. Bitte versuche es später erneut.',429);
      const row=await env.DB.prepare("SELECT sealed_code,session_token,expires,code_hash FROM class_access WHERE id=1 AND expires>? AND sent=1 AND attempts<100 AND code_hash LIKE 'v2:%'").bind(now).first();
      if(!row)return answer('Es ist kein gültiger Klassencode aktiv.',409);
      if(!row.sealed_code)return answer('Dieser ältere Code kann nicht angezeigt werden. Verwende die E-Mail oder fordere nach Ablauf einen neuen Code an.',409);
      try{
        const code=await openClassCode(env,row);
        if(!/^\d{6}$/.test(code)||await classDigest(env,code)!==row.code_hash)return answer('Der Code konnte nicht sicher gelesen werden.',409);
        const stillCurrent=await env.DB.prepare('SELECT 1 FROM class_access WHERE id=1 AND session_token=? AND expires>? AND sent=1 AND attempts<100').bind(row.session_token,Math.floor(Date.now()/1000)).first();
        if(!stillCurrent)return answer('Der Klassencode ist nicht mehr gültig.',409);
        return Response.json({code,expires:row.expires},{headers});
      }catch{return answer('Der Code konnte nicht sicher gelesen werden.',409);}
    }
    case '/admin/pause':
    case '/admin/resume':
      await env.DB.prepare('INSERT INTO atlas_settings VALUES (1,?) ON CONFLICT(id) DO UPDATE SET paused=excluded.paused').bind(url.pathname.endsWith('/pause')?1:0).run();
      return answer(url.pathname.endsWith('/pause')?'Atlas pausiert.':'Atlas wieder online.');
    case '/admin/revoke':
      await env.DB.batch([env.DB.prepare('DELETE FROM class_access WHERE id=1'),env.DB.prepare("UPDATE atlas_logins SET revoked=1 WHERE code_generation<>'owner-atlas' AND expires>?").bind(now)]);
      return answer('Klassencode und laufende Klassenanmeldungen wurden deaktiviert.');
    case '/admin/request':
      return requestCode('Verwaltung',env,now);
    case '/admin/revoke-all-visitors': {
      if(!user.owner) return answer('Nur der Hauptadmin kann alle Besucher abmelden.',403);
      const r=await env.DB.prepare("UPDATE atlas_logins SET revoked=1 WHERE revoked=0 AND expires>? AND (code_generation='owner-atlas' OR code_generation=(SELECT session_token FROM class_access WHERE id=1))").bind(now).run();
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
        env.DB.prepare('UPDATE atlas_admin_sessions_v2 SET revoked=1 WHERE alias=?').bind(alias)
      ]);
      return r.meta.changes?answer('Admin-Zugang und Sitzungen entzogen.'):answer('Admin nicht gefunden.',404);
    }
    default:return answer('Nicht gefunden.',404);
  }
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
async function requestCode(name, env, now) {
  if (!validName(name)) return answer('Bitte gib einen gültigen Namen ein.', 400);
  if (!env.RESEND_API_KEY || !env.ATLAS_CLASS_EMAIL || !env.ATLAS_MAIL_FROM) return answer('Der Mailversand ist gerade nicht verfügbar.', 503);
  if ((env.ATLAS_OTP_SECRET?.trim().length || 0)<32) return answer('Der Zugang ist noch nicht vollständig konfiguriert.',503);
  const code = sixDigitCode();
  const token = crypto.randomUUID();
  const expires = now + lifetime;
  const row = await env.DB.prepare(
    'INSERT INTO class_access (id, code_hash, session_token, expires, sealed_code) VALUES (1, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET code_hash=excluded.code_hash, session_token=excluded.session_token, expires=excluded.expires, sealed_code=excluded.sealed_code, attempts=0, sent=0 WHERE class_access.expires <= ? OR class_access.code_hash NOT LIKE \'v2:%\' RETURNING id'
  ).bind(await classDigest(env,code), token, expires, await sealClassCode(env,code,token,expires), now).first();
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
      body:JSON.stringify({from:env.ATLAS_MAIL_FROM, to:[env.ATLAS_CLASS_EMAIL],subject:'Klassencode für den Klangatlas',text:name+' hat einen sechsstelligen Klassencode angefordert.\n\nCode: '+code+'\n\nEr gilt 30 Minuten ab Anforderung für die ganze Klasse.'}),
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
  await env.DB.prepare('UPDATE class_access SET sent=1 WHERE id=1 AND session_token=?').bind(token).run();
  return answer('Der Klassencode wurde an die Verwaltung gesendet.');
}
function normalizeAccessCode(value) {
  return String(value??'').normalize('NFKC').replace(/[\s\u200B-\u200D\uFEFF-]/g,'');
}
async function verify(code, name, request, env, now) {
  code=normalizeAccessCode(code);
  if (!validName(name)) return answer('Bitte gib zuerst deinen Namen ein.',400);
  if (!/^\d{6}$/.test(code)) return answer('Bitte gib den sechsstelligen Klassencode ein.',400);
  if ((env.ATLAS_OTP_SECRET?.trim().length || 0)<32) return answer('Der Zugang ist noch nicht vollständig konfiguriert.',503);
  const digest=await classDigest(env,code);
  const row = await env.DB.prepare(
    'UPDATE class_access SET attempts=attempts+CASE WHEN code_hash=? THEN 0 ELSE 1 END WHERE id=1 AND expires>? AND sent=1 AND attempts<100 AND code_hash LIKE \'v2:%\' RETURNING code_hash,session_token,expires'
  ).bind(digest, now).first();
  if (!row || row.code_hash !== digest) return answer('Der Code ist falsch, abgelaufen oder vorübergehend gesperrt.',403);
  return createSession(row,name,request,env,now);
}
async function createSession(row, name, request, env, now) {
  const session = crypto.randomUUID(), info=connectionInfo(request);
  await env.DB.batch([
    env.DB.prepare('DELETE FROM atlas_logins WHERE signed_in <= ?').bind(now-86400),
    env.DB.prepare('INSERT INTO atlas_logins (token, code_generation, name, signed_in, expires, ip_address, session_id, device, location, network, geo_lat, geo_lon) VALUES (?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(await hash(session),row.session_token,name,now,row.expires,info.ip,crypto.randomUUID(),info.device,info.location,info.network,info.geoLat,info.geoLon)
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
  async scheduled(event,env,ctx) {ctx.waitUntil(purgeSessions(env.DB,Math.floor(Date.now()/1000)));},
  async fetch(request, env) {
    try {
      const url = new URL(request.url);
      const now = Math.floor(Date.now()/1000);
      if (['GET','HEAD'].includes(request.method) && url.pathname==='/favicon.svg') return file(request,assets['/favicon.svg']);
      if (['GET','HEAD'].includes(request.method) && ['/datenschutz','/impressum','/hinweise'].includes(url.pathname)) return serveLegal(url.pathname,request,env);
      if (['GET','HEAD'].includes(request.method) && ['/entry.css','/pixel-field.js'].includes(url.pathname)) {
        return file(request,assets[url.pathname]);
      }
      if (url.pathname==='/admin' || url.pathname.startsWith('/admin/')) return await admin(request,url,env,now);
      if (url.pathname==='/admin-ui'||url.pathname.startsWith('/admin-ui/')) return answer('Nicht gefunden.',404);
      if (await paused(env.DB)) {
        return request.method==='GET' && url.pathname==='/' ? html(maintenancePage,request,503) : answer('The atlas is temporarily paused.',503);
      }
      if (request.method==='GET' && url.pathname==='/') {
        const day = new Date(now*1000).toISOString().slice(0,10);
        await env.DB.prepare('INSERT INTO atlas_visits VALUES (?,1) ON CONFLICT(day) DO UPDATE SET page_views=page_views+1').bind(day).run();
      }
      if (request.method==='POST'  && ['/access/request','/access/verify'].includes(url.pathname)) {
        if (request.headers.get('Origin')!==url.origin) return answer('Anfrage abgelehnt.',403);
        if (request.headers.get('Content-Type')?.split(';')[0].trim().toLowerCase()!=='application/x-www-form-urlencoded') return answer('Ungültiges Formular.',415);
        const input=await boundedForm(request,2048);
        if(!input||!input.has('name'))return answer('Ungültiges Formular.',400);
        if ((env.ATLAS_OTP_SECRET?.trim().length || 0)<32) return answer('Der Zugang ist noch nicht vollständig konfiguriert.',503);
        const requesting=url.pathname==='/access/request';
        if (!await rateLimit(env,request,requesting?'class-request':'class-verify',requesting?40:100,now)) return answer('Zu viele Anfragen. Bitte versuche es in zehn Minuten erneut.',429);
        return await (url.pathname==='/access/request'
          ? requestCode(input.get('name')?.trim(),env,now)
          : verify(input.get('code')?.trim()||'',input.get('name')?.trim(),request,env,now));
      }
      if (!['GET','HEAD'].includes(request.method)) return answer('Anfrage abgelehnt.',405);
      const token = request.headers.get('Cookie')?.match(/(?:^|;\s*)__Host-atlas=([0-9a-f-]{36})(?:;|$)/)?.[1];
      if (token) {
        const access = await env.DB.prepare('SELECT l.token FROM atlas_logins l LEFT JOIN class_access c ON c.id=1 WHERE l.token=? AND l.expires>? AND l.revoked=0 AND (c.session_token=l.code_generation OR l.code_generation=\'owner-atlas\')').bind(await hash(token),now).first();
        if (access) return await file(request,assets[url.pathname==='/'?'/index.html':url.pathname]);
      }
      if (url.pathname!=='/' && url.pathname!=='/index.html') return answer('Klassencode erforderlich.',401);
      return html(lockedPage,request);
    } catch {
      return answer('Der Zugang ist vorübergehend nicht verfügbar.',503);
    }
  }
};
