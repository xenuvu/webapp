import test from 'node:test';
import assert from 'node:assert/strict';
import {DatabaseSync} from 'node:sqlite';
import {readFile,readdir} from 'node:fs/promises';
import worker from '../dist/server/index.js';

test('split hosts, real OTP flow with fake mail, timed DNS, expiry and fail-closed behavior', async () => {
  const sqlite=new DatabaseSync(':memory:');
  for(const name of (await readdir(new URL('../drizzle/',import.meta.url))).filter(x=>x.endsWith('.sql')).sort())
    sqlite.exec(await readFile(new URL('../drizzle/'+name,import.meta.url),'utf8'));
  const statement=(sql,values=[])=>{
    const p=sqlite.prepare(sql);
    return {bind:(...args)=>statement(sql,args), first:async()=>p.get(...values)||null,
      run:async()=>({meta:p.run(...values)}),all:async()=>({results:p.all(...values)}),
      execute:()=>p.columns().length?{results:p.all(...values)}:{meta:p.run(...values)}};
  };
  const env={DB:{prepare:statement,async batch(items){sqlite.exec('BEGIN');try{const r=items.map(x=>x.execute());sqlite.exec('COMMIT');return r;}catch(e){sqlite.exec('ROLLBACK');throw e;}}},
    ATLAS_ADMIN_HOST:'admin.srjakob.com',ATLAS_PUBLIC_HOST:'atlas.srjakob.com',
    ATLAS_PUBLIC_ZONE_ID:'a'.repeat(32),ATLAS_PUBLIC_DNS_TOKEN:'test-only',
    ATLAS_OTP_SECRET:'test-only-long-random-secret-for-fixture',
    RESEND_API_KEY:'fake-mail',ATLAS_MAIL_FROM:'sender@example.invalid',ATLAS_ADMIN_EMAIL:'owner@example.invalid'};
  const records=[],original=globalThis.fetch;
  let mailed,failDns=false;
  globalThis.fetch=async (url,init)=>{
    if(url==='https://api.resend.com/emails'){
      mailed=JSON.parse(init.body);
      return Response.json({id:'fake-sent'});
    }
    assert.ok(url.startsWith('https://api.cloudflare.com/client/v4/zones/'+'a'.repeat(32)+'/dns_records'));
    assert.equal(init.headers.Authorization,'Bearer test-only');
    if(failDns)return Response.json({success:false},{status:503});
    if(init.method==='GET')return Response.json({success:true,result:records});
    if(init.method==='POST'){const record={...JSON.parse(init.body),id:'b'.repeat(32)};records.push(record);return Response.json({success:true,result:record});}
    if(init.method==='DELETE'){assert.equal(url.split('/').at(-1),'b'.repeat(32));records.splice(0,1);return Response.json({success:true});}
    assert.fail('Unexpected method');
  };
  const call=(host,path,form,cookie)=>{
    const origin='https://'+host;
    return worker.fetch(new Request(origin+path,{method:form===undefined?'GET':'POST',
      headers:{Origin:origin,...(cookie?{Cookie:cookie}:{})},...(form===undefined?{}:{body:new URLSearchParams(form)})}),env);
  };
  const pub=(path,form,cookie)=>call(env.ATLAS_PUBLIC_HOST,path,form,cookie);
  const admin=(path,form,cookie)=>call(env.ATLAS_ADMIN_HOST,path,form,cookie);
  try {
    for(const path of ['/','/impressum','/datenschutz','/hinweise','/favicon.svg','/teacher','/admin','/admin/data','/index.html']){
      const r=await pub(path);assert.equal(r.status,404,path);assert.equal(await r.text(),'');
    }
    assert.equal((await call('worker.example.dev','/admin')).status,404);
    assert.equal((await admin('/')).headers.get('location'),'/admin');
    assert.equal((await admin('/teacher')).status,404);
    assert.equal((await admin('/admin/data')).status,403);
    assert.equal((await admin('/admin/identify',{alias:'admin'})).status,200);
    const sent=await admin('/admin/send',{alias:'admin'});
    assert.equal(sent.status,200);assert.deepEqual(mailed.to,['owner@example.invalid']);
    const challenge=sent.headers.getSetCookie()[0].split(';')[0];
    const verified=await admin('/admin/verify',{code:mailed.text.match(/\d{6}/)[0]},challenge);
    assert.equal(verified.status,303);
    const cookie=verified.headers.getSetCookie()[0].split(';')[0];
    assert.equal((await admin('/admin',undefined,cookie)).status,200);
    assert.equal((await pub('/admin',undefined,cookie)).status,404);
    assert.equal((await admin('/admin/resume',{minutes:'61'},cookie)).status,400);
    assert.equal((await admin('/admin/resume',{minutes:'1'},cookie)).status,200);
    assert.equal(records.length,1);assert.equal(records[0].name,env.ATLAS_PUBLIC_HOST);
    assert.equal((await pub('/')).status,200);
    assert.equal((await pub('/impressum')).status,200);
    assert.equal((await pub('/admin/data',undefined,cookie)).status,404);
    assert.equal((await admin('/admin/resume',{minutes:'60'},cookie)).status,409);
    assert.equal((await admin('/admin/pause',{},cookie)).status,200);assert.equal(records.length,0);
    assert.equal((await pub('/')).status,404);
    failDns=true;
    assert.equal((await admin('/admin/resume',{minutes:'1'},cookie)).status,502);
    assert.equal((await pub('/')).status,404);
    failDns=false;
    assert.equal((await admin('/admin/resume',{minutes:'1'},cookie)).status,200);
    const now=Math.floor(Date.now()/1000);
    sqlite.prepare('UPDATE atlas_availability SET started=?,deadline=? WHERE id=1').run(now-61,now-1);
    assert.equal((await pub('/')).status,404);assert.equal((await pub('/impressum')).status,404);
    const tasks=[];await worker.scheduled({cron:'* * * * *',scheduledTime:now*1000},env,{waitUntil:p=>tasks.push(p)});
    await Promise.all(tasks);assert.equal(records.length,0);
    assert.equal((await admin('/admin',undefined,cookie)).status,200);
    records.push({name:env.ATLAS_PUBLIC_HOST,type:'CNAME',content:'other.example.invalid',id:'c'.repeat(32)});
    assert.equal((await admin('/admin/resume',{minutes:'1'},cookie)).status,502);
    assert.equal(records.length,1,'unmanaged DNS must not be deleted');
    assert.equal((await pub('/')).status,404);
    records.length=0;
    env.ATLAS_PUBLIC_DNS_TOKEN='';
    assert.equal((await admin('/admin/resume',{minutes:'1'},cookie)).status,503);
    assert.equal((await pub('/')).status,404);
  } finally {globalThis.fetch=original;sqlite.close();}
});
