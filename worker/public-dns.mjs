// Final availability is enforced by the request handler, even while DNS caches
// or Cloudflare's control plane are converging. Only our own record is mutable.
const atlasDnsMarker = 'Klangatlas timed public access';
function splitAtlas(env) {
  return Boolean(env.ATLAS_ADMIN_HOST || env.ATLAS_PUBLIC_HOST);
}
function atlasDnsConfigured(env) {
  return Boolean(splitAtlas(env) && env.ATLAS_ADMIN_HOST === 'admin.srjakob.com'
    && env.ATLAS_PUBLIC_HOST === 'atlas.srjakob.com'
    && /^[a-f0-9]{32}$/.test(env.ATLAS_PUBLIC_ZONE_ID || '')
    && env.ATLAS_PUBLIC_DNS_TOKEN?.trim());
}
async function atlasDnsApi(env, method, suffix='', body) {
  if (!atlasDnsConfigured(env)) throw new Error('Public DNS management not configured');
  const res = await fetch('https://api.cloudflare.com/client/v4/zones/'+env.ATLAS_PUBLIC_ZONE_ID+'/dns_records'+suffix,{
    method, redirect:'error', signal:AbortSignal.timeout(8000),
    headers:{Authorization:'Bearer '+env.ATLAS_PUBLIC_DNS_TOKEN,'Content-Type':'application/json'},
    ...(body ? {body:JSON.stringify(body)} : {})
  });
  const result=await res.json();
  if(!res.ok || !result.success) throw new Error('Public DNS request failed');
  return result.result;
}
async function atlasPublicRecords(env) {
  const name=env.ATLAS_PUBLIC_HOST;
  const records=await atlasDnsApi(env,'GET','?name.exact='+encodeURIComponent(name));
  if(!Array.isArray(records)) throw new Error('Invalid public DNS response');
  // Do not touch third-party records, a managed custom domain, or other hostnames.
  const relevant=records.filter(r=>r.name===name && ['A','AAAA','CNAME'].includes(r.type));
  const owned=relevant.filter(r=>r.type==='AAAA' && r.content==='100::' && r.proxied===true
    && r.comment===atlasDnsMarker && /^[a-f0-9]{32}$/.test(r.id));
  if(owned.length!==relevant.length || owned.length>1) throw new Error('Unexpected public DNS record');
  return owned;
}
async function syncAtlasPublicDns(env, expectedOnline) {
  if(!splitAtlas(env)) return true;
  if(!atlasDnsConfigured(env)) return false;
  try {
    const records=await atlasPublicRecords(env);
    const state=await atlasPause(env.DB,Math.floor(Date.now()/1000));
    if(state.manual && records.length) await atlasDnsApi(env,'DELETE','/'+records[0].id);
    if(!state.manual && !records.length) await atlasDnsApi(env,'POST','',{
      name:env.ATLAS_PUBLIC_HOST,type:'AAAA',content:'100::',proxied:true,ttl:1,comment:atlasDnsMarker
    });
    // Re-read state and DNS after changes. A later cron retries races or API failures.
    const latest=await atlasPause(env.DB,Math.floor(Date.now()/1000));
    const actual=await atlasPublicRecords(env);
    if(typeof expectedOnline==="boolean" && expectedOnline===latest.manual) return false;
    return latest.manual ? actual.length===0 : actual.length===1;
  } catch { return false; }
}
function atlasUnavailable() {
  return new Response(null,{status:404,headers:{'Cache-Control':'no-store','X-Robots-Tag':'noindex, nofollow'}});
}
