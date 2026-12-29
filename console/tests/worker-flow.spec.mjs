import {test, expect} from "@playwright/test";
import {createServer} from "node:http";
import {once} from "node:events";
import {readFile, readdir} from "node:fs/promises";
import {DatabaseSync} from "node:sqlite";
import worker from "../../dist/server/index.js";

async function startFixture({telegram = true, telegramFails = false, githubTopic, telegramPhotoFails = false, statusTopic, statusEditResponse, updatesChannel, statusDeleteResponse, classChat, classTopic, pinResponse} = {}) {
  const sqlite = new DatabaseSync(":memory:");
  const migrations = new URL("../../drizzle/", import.meta.url);
  for (const name of (await readdir(migrations)).filter(name=>name.endsWith(".sql")).sort()) {
    sqlite.exec(await readFile(new URL(name,migrations),"utf8"));
  }

  // Classroom flows require an explicit bounded availability window.
  const opened = Math.floor(Date.now()/300000)*300;
  sqlite.prepare("INSERT INTO atlas_availability(id,started,deadline) VALUES(1,?,?)").run(opened-1,opened+3599);

  function statement(sql, values = []) {
    const prepared = sqlite.prepare(sql);
    return {
      bind: (...args) => statement(sql,args),
      first: async () => prepared.get(...values) ?? null,
      run: async () => ({meta:prepared.run(...values)}),
      all: async () => ({results:prepared.all(...values)}),
      execute: () => prepared.columns().length ? {results:prepared.all(...values)} : {meta:prepared.run(...values)}
    };
  }
  const env = {
    DB: {prepare:statement, async batch(items) {
      sqlite.exec("BEGIN");
      try {const result=items.map(item=>item.execute());sqlite.exec("COMMIT");return result;}
      catch(error){sqlite.exec("ROLLBACK");throw error;}
    }},
    RESEND_API_KEY:"fixture",
    ATLAS_OTP_SECRET:"local-fixture-key-never-used-outside-tests",
    ATLAS_ASSIGNED_SECRET:"local-assigned-fixture-key-never-used-outside-tests",
    ATLAS_ADMIN_EMAIL:"owner@example.invalid",
    ATLAS_MAIL_FROM:"sender@example.invalid",
    ATLAS_CLASS_EMAIL:"classes@example.invalid",
    GITHUB_READ_TOKEN:"fixture-read-token",
    TELEGRAM_GITHUB_TOPIC_ID:githubTopic,
    TELEGRAM_STATUS_TOPIC_ID:statusTopic,
    TELEGRAM_STATUS_CHAT_ID:updatesChannel,
    TELEGRAM_GITHUB_CHAT_ID:updatesChannel,
    TELEGRAM_CLASS_CHAT_ID:classChat,
    TELEGRAM_CLASS_TOPIC_ID:classTopic,
    ...(telegram ? {TELEGRAM_BOT_TOKEN:"123:fixture-token",TELEGRAM_CHAT_ID:"-1001234567890"} : {})
  };
  const sent = [];
  const telegramMessages = [];
  const telegramEdits = [];
  const telegramPhotos = [];
  const telegramUpdates = [];
  const telegramPosts = [];
  const telegramDeletes = [];
  const telegramPins = [];
  const githubCommits = [{sha:"a".repeat(40),commit:{message:"Previous commit"}}];
  const githubComments = [];
  const githubIssues = [];
  const telegramDocuments = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (url === "https://api.telegram.org/bot123:fixture-token/getMe") {
      return Response.json({ok:true,result:{username:"klangatlas_test_bot"}});
    }
    if (url === "https://api.telegram.org/bot123:fixture-token/getUpdates") {
      const {offset=0,limit}=JSON.parse(init.body);
      return Response.json({ok:true,result:telegramUpdates.filter(update=>update.update_id>=offset).slice(0,limit)});
    }
    if (url === "https://api.telegram.org/bot123:fixture-token/sendMessage") {
      expect(init.redirect).toBe("manual");
      const message=JSON.parse(init.body);
      telegramMessages.push(message);
      telegramPosts.push(message.text);
      return Response.json({ok:!telegramFails,result:{message_id:telegramMessages.length}}, {status:telegramFails ? 503 : 200});
    }
    if (url === "https://api.telegram.org/bot123:fixture-token/editMessageText") {
      const edit=JSON.parse(init.body);
      telegramEdits.push(edit);
      if (edit.text.includes("Klangatlas · Status") && statusEditResponse) return statusEditResponse();
      return Response.json({ok:true});
    }
    if (url === "https://api.telegram.org/bot123:fixture-token/deleteMessage") {
      const body=JSON.parse(init.body);
      telegramDeletes.push(body);
      return statusDeleteResponse?.(body) || Response.json({ok:true,result:true});
    }
    if (/^https:\/\/api\.telegram\.org\/bot123:fixture-token\/(?:pin|unpin)ChatMessage$/.test(url)) {
      const action=url.split("/").at(-1);
      const body=JSON.parse(init.body);
      telegramPins.push({action,...body});
      return pinResponse?.(action,body) || Response.json({ok:true,result:true});
    }
    if (url === "https://api.telegram.org/bot123:fixture-token/sendPhoto") {
      telegramPhotos.push(init.body);
      telegramPosts.push(init.body.get("caption"));
      if (telegramPhotoFails) return Response.json({ok:false,error_code:400}, {status:400});
      return Response.json({ok:true,result:{message_id:100}});
    }
    if (url === "https://api.telegram.org/bot123:fixture-token/sendDocument") {
      telegramDocuments.push(init.body);
      return Response.json({ok:true,result:{message_id:101}});
    }
    if (url.startsWith("https://api.github.com/repos/xenuvu/webapp/")) {
      expect(init.headers.Authorization).toBe("Bearer fixture-read-token");
      expect(init.redirect).toBe("manual");
      return Response.json(url.includes("/issues/comments?") ? githubComments : url.includes("/issues?") ? githubIssues : githubCommits);
    }
    if (url !== "https://api.resend.com/emails") return originalFetch(url,init);
    sent.push(JSON.parse(init.body));
    return Response.json({id:"synthetic-email"});
  };

  const server = createServer(async (req,res) => {
    try {
      const init = {method:req.method,headers:req.headers};
      if (req.method === "POST") Object.assign(init,{body:req,duplex:"half"});
      const result = await worker.fetch(new Request("http://"+req.headers.host+req.url,init),env);
      const headers = Object.fromEntries(result.headers);
      if (result.headers.has("set-cookie")) headers["set-cookie"] = result.headers.getSetCookie();
      res.writeHead(result.status,headers).end(Buffer.from(await result.arrayBuffer()));
    } catch (error) {
      res.writeHead(500).end(error.message);
    }
  }).listen(0,"127.0.0.1");
  await once(server,"listening");
  return {url:`http://127.0.0.1:${server.address().port}`,sent, telegramMessages, telegramEdits, telegramPhotos, telegramPosts, telegramDeletes, telegramPins, githubCommits, githubComments, githubIssues, telegramDocuments, sqlite,
    telegramUpdate(text,{id=123456,username="example_admin",type="private"}={}) {
      telegramUpdates.push({update_id:telegramUpdates.length+1,message:{
        chat:{id,type},from:{id,username},text,date:Math.floor(Date.now()/1000)
      }});
    },
    scheduled: async seconds => {
      const tasks=[];
      await worker.scheduled({cron:"* * * * *",scheduledTime:seconds*1000},env,{waitUntil:task=>tasks.push(task)});
      await Promise.all(tasks);
    },
    stop:async()=>{
    globalThis.fetch = originalFetch;
    server.closeAllConnections();
    await new Promise(resolve=>server.close(resolve));
    sqlite.close();
  }};
}

test("class email, browser access, maps, audio, quiz and preferences", async ({page}) => {
  const fixture = await startFixture();
  const errors = [];
  page.on("pageerror",error=>errors.push(error.message));
  try {
    await page.goto(fixture.url+"/");
    expect((await page.request.get(fixture.url+"/audio/jig.mp3")).status()).toBe(401);
    await expect(page.getByRole("heading",{name:"Klassenzugang",exact:true})).toBeVisible();
    await expect(page.locator("main :is(img, svg, figure)")).toHaveCount(0);
    await expect(page.getByLabel("Dein Name")).toHaveCount(0);
    await page.getByRole("button",{name:"Code anfordern"}).click();
    await expect(page.getByLabel("Klassencode",{exact:true})).toBeVisible();
    expect(fixture.sent[0].to).toEqual(["classes@example.invalid"]);
    const classCode = fixture.sent[0].text.match(/\b\d{6}\b/)[0];
    expect(fixture.telegramMessages).toEqual([{
      chat_id:"-1001234567890",
      parse_mode:"HTML",
      text:expect.stringContaining("<code>"+classCode+"</code>"),
      reply_markup:{inline_keyboard:[[{text:"Open Klangatlas",url:"https://atlas.srjakob.com/"}]]}
    }]);
    const classInput = page.getByLabel("Klassencode",{exact:true});
    await classInput.evaluate((input, value)=>{
      const clipboardData = new DataTransfer();
      clipboardData.setData("text/plain", value);
      input.dispatchEvent(new ClipboardEvent("paste", {clipboardData,bubbles:true,cancelable:true}));
    },classCode.slice(0, 3) + " - " + classCode.slice(3));
    await expect(classInput).toHaveValue(classCode);
    await expect(page.locator('[data-slot="input-otp-slot"]')).toHaveText([...classCode]);
    await page.getByRole("button",{name:"Atlas öffnen"}).click();
    await expect(page.getByRole("heading",{name:"Von Irland über den Atlantik"})).toBeVisible();
    expect(fixture.sqlite.prepare("SELECT name,ip_address,device,location,network,geo_lat,geo_lon FROM atlas_logins").get()).toEqual({name:"",ip_address:null,device:null,location:null,network:null,geo_lat:null,geo_lon:null});
    const atlasNav = page.getByRole("navigation",{name:"Atlas",exact:true});
    await atlasNav.getByRole("button",{name:"Atlas teilen",exact:true}).click();
    await expect(page.getByRole("dialog").getByRole("img",{name:"QR-Code für atlas.srjakob.com"})).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toBeHidden();
    await page.emulateMedia({reducedMotion:"no-preference"});
    const map = page.locator("#map");
    await expect.poll(()=>map.evaluate(node=>node.clientHeight / node.clientWidth)).toBeCloseTo(.51, 2);
    const passage = page.locator(".passage");
    await passage.evaluate(element=>element.scrollIntoView({block:"center",behavior:"instant"}));
    await expect.poll(()=>passage.evaluate(element=>Number(element.style.getPropertyValue("--photo-zoom")))).toBeGreaterThan(1.05);
    const stations = page.getByRole("navigation",{name:"Station wählen"});
    await stations.getByRole("button",{name:/Cobh/}).click();
    await expect(page.locator("#station-title")).toHaveText("Cobh");
    await expect.poll(()=>page.locator(".station-photo img").evaluate(image=>image.naturalWidth)).toBeGreaterThan(0);
    await page.getByRole("button",{name:"Nächste Station"}).click();
    await expect(page.locator("#station-title")).toHaveText("Ellis Island");
    await expect(page.locator("audio")).toHaveAttribute("src","/audio/reel.mp3");
    await expect(page.getByRole("progressbar",{name:"Besuchte Stationen"})).toHaveAttribute("aria-valuenow","2");
    await page.getByRole("button",{name:"Hörbeispiel abspielen",exact:true}).click();
    await expect(page.getByRole("button",{name:"Hörbeispiel pausieren",exact:true})).toBeVisible();
    await page.getByRole("button",{name:"Hörbeispiel pausieren",exact:true}).click();
    await page.getByRole("button",{name:"Irland",exact:true}).click();
    await page.getByRole("button",{name:"Strokestown auf der Karte",exact:true}).click();
    await expect(page.locator("#station-title")).toHaveText("Strokestown");
    await page.getByRole("button",{name:"Suchaufgabe",exact:true}).click();
    await page.getByLabel("Abfahrt").selectOption("Cobh");
    await page.getByRole("dialog").getByLabel("Ankunft").selectOption("Ellis Island");
    await page.getByRole("button",{name:"Antwort prüfen"}).click();
    await expect(page.getByRole("dialog").getByRole("status")).toContainText("Richtig.");
    const exitWasAnimated = await page.getByRole("dialog").evaluate(dialog=>new Promise(resolve=>{
      const timeout = setTimeout(()=>resolve(false),1500);
      dialog.addEventListener("animationstart",event=>{
        if(event.target!==dialog || event.animationName!=="atlas-close") return;
        clearTimeout(timeout);
        resolve(true);
      });
      dialog.querySelector('button[aria-label="Schließen"]').click();
    }));
    expect(exitWasAnimated).toBe(true);
    await expect(page.getByRole("dialog")).toBeHidden();
    await page.getByRole("button",{name:"Einstellungen",exact:true}).click();
    await page.getByLabel("Animationen").selectOption("off");
    await page.getByLabel("Pixelhintergrund").selectOption("off");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-motion","off");
    await expect(page.locator("html")).toHaveAttribute("data-atlas-pixels","off");
    await page.setViewportSize({width:360,height:770});
    await page.getByRole("button",{name:"Menü öffnen",exact:true}).click();
    await expect(page.getByRole("dialog").getByRole("button",{name:"Atlas teilen",exact:true})).toBeVisible();
    await page.getByRole("dialog").getByRole("link",{name:"Route",exact:true}).click();
    await expect(page.getByRole("dialog")).toBeHidden();
    await stations.getByRole("button",{name:/Strokestown/}).focus();
    await page.keyboard.press("Enter");
    await expect(page.locator("#station-title")).toHaveText("Strokestown");
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(361);
    expect(errors).toEqual([]);
  } finally { await fixture.stop(); }
});

test("production Worker layout, admin email OTP and session invalidation", async ({page}) => {
  let canPinNext=false;
  const fixture = await startFixture({classTopic:"40",pinResponse:(action,message)=>{
    if (action==="pinChatMessage" && message.message_id===3 && !canPinNext) {
      return Response.json({ok:false,error_code:400,description:"Bad Request: not enough rights to pin a message"},{status:400});
    }
    return null;
  }});
  try {
    await page.setViewportSize({width:320,height:750});
    await page.goto(fixture.url+"/admin");
    await expect(page.getByRole("heading",{name:"Admin-Anmeldung"})).toBeVisible();
    await expect(page.locator("main :is(img, svg, figure)")).toHaveCount(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(321);
    await page.getByLabel("Admin-Kürzel").fill("admin");
    await page.getByRole("button",{name:"Weiter",exact:true}).click();
    await expect(page.getByRole("button",{name:"Code anfordern"})).toBeVisible();
    await page.getByRole("button",{name:"Code anfordern"}).click();
    await expect(page.getByLabel("E-Mail-Code")).toBeVisible();
    expect(fixture.sent[0].to).toEqual(["owner@example.invalid"]);
    expect(fixture.telegramMessages).toEqual([]);
    const adminCode = fixture.sent[0].text.match(/\b\d{6}\b/)[0];
    const adminInput = page.getByLabel("E-Mail-Code");
    await adminInput.pressSequentially(adminCode.slice(0, 3));
    await expect(page.locator('[data-slot="input-otp-slot"]')).toHaveText([...adminCode.slice(0, 3), "·", "·", "·"]);
    await expect(page.locator('[data-slot="input-otp-slot"]').nth(3)).toHaveAttribute("data-active", "true");
    await adminInput.pressSequentially(adminCode.slice(3));
    await page.getByRole("button",{name:"Anmelden",exact:true}).click();
    await expect(page.getByRole("heading",{name:"Willkommen, admin",exact:true})).toBeVisible();
    const headers = {Origin:fixture.url};
    expect((await page.request.post(fixture.url+"/admin/request",{headers})).ok()).toBe(true);
    expect((await page.request.post(fixture.url+"/admin/send-class-telegram",{headers})).ok()).toBe(true);
    expect(fixture.telegramMessages).toHaveLength(2);
    expect(fixture.telegramMessages[0]).toMatchObject({chat_id:"-1001234567890",message_thread_id:40});
    expect(fixture.telegramMessages[1]).toEqual(fixture.telegramMessages[0]);
    expect(fixture.sent).toHaveLength(2);
    const now=Math.floor(Date.now()/1000);
    await fixture.scheduled(now);
    expect(fixture.telegramPins).toEqual([{action:"pinChatMessage",chat_id:"-1001234567890",message_id:1,disable_notification:true}]);
    expect((await page.request.post(fixture.url+"/admin/revoke",{headers})).ok()).toBe(true);
    await fixture.scheduled(now+60);
    expect(fixture.telegramEdits).toHaveLength(2);
    expect(fixture.telegramEdits[0].text).toContain("<b>Disabled by admin</b>");
    expect(fixture.telegramEdits[0].text).toMatch(/<s>\d{6}<\/s>/);

    expect((await page.request.post(fixture.url+"/admin/request",{headers})).ok()).toBe(true);
    await fixture.scheduled(now+120);
    expect(fixture.sqlite.prepare("SELECT last_error FROM class_telegram_pins WHERE topic_id=40").get().last_error).toBe(403);
    expect(fixture.telegramPins.map(({action,message_id})=>[action,message_id])).toEqual([
      ["pinChatMessage",1],["pinChatMessage",3]
    ]);
    canPinNext=true;
    await fixture.scheduled(now+180);
    expect(fixture.telegramPins.map(({action,message_id})=>[action,message_id])).toEqual([
      ["pinChatMessage",1],["pinChatMessage",3],["pinChatMessage",3],["unpinChatMessage",1]
    ]);

    await page.getByRole("button",{name:"Navigation öffnen"}).click();
    await page.getByRole("button",{name:"Admin-Konten",exact:true}).click();
    await page.getByRole("button",{name:"Konto hinzufügen"}).click();
    await page.getByRole("textbox",{name:/^Kürzel/}).fill("assistenz");
    await page.getByLabel("E-Mail-Adresse").fill("assistant@example.invalid");
    await page.getByRole("button",{name:"Konto speichern"}).click();
    await expect(page.getByText("assistant@example.invalid")).toBeVisible();
    await page.getByRole("button",{name:"Zugang entziehen"}).click();
    await page.getByRole("button",{name:"Bestätigen"}).click();
    await expect(page.getByText("assistant@example.invalid")).toHaveCount(0);
    await page.getByRole("button",{name:"Abmelden",exact:true}).click();
    await expect(page.getByRole("heading",{name:"Admin-Anmeldung"})).toBeVisible();
    expect((await page.request.get(fixture.url+"/admin/data")).status()).toBe(403);
    await page.goto(fixture.url+"/datenschutz");
    await expect(page.getByRole("link",{name:"Xenuvu auf GitHub"})).toHaveAttribute("href","https://github.com/xenuvu");
    await expect.poll(()=>page.locator(".legal-art img").evaluate(image=>image.naturalWidth)).toBeGreaterThan(0);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(321);
  } finally { await fixture.stop(); }
});

test("Telegram failure preserves email and does not resend an active class code", async ({request}) => {
  const fixture = await startFixture({telegramFails:true,classChat:"-1002223334445"});
  try {
    const send = () => request.post(fixture.url+"/access/request", {
      headers:{Origin:fixture.url},
      form:{name:"Test Person"}
    });
    expect((await send()).ok()).toBe(true);
    expect((await send()).ok()).toBe(true);
    expect(fixture.sent).toHaveLength(1);
    expect(fixture.telegramMessages).toHaveLength(1);
    expect(fixture.telegramMessages[0].chat_id).toBe("-1002223334445");
    const code = fixture.sent[0].text.match(/\b\d{6}\b/)[0];
    const verify = await request.post(fixture.url+"/access/verify", {
      headers:{Origin:fixture.url},
      form:{name:"Test Person", code}
    });
    expect(verify.ok()).toBe(true);
    expect(fixture.sent[0].text).not.toContain("Test Person");
    expect(fixture.sqlite.prepare("SELECT name,ip_address,device,location,network,geo_lat,geo_lon FROM atlas_logins").get()).toEqual({name:"",ip_address:null,device:null,location:null,network:null,geo_lat:null,geo_lon:null});
  } finally { await fixture.stop(); }
});

test("Telegram edits expired codes and posts each new GitHub commit with a button", async ({request}) => {
  const fixture = await startFixture();
  try {
    const response = await request.post(fixture.url+"/access/request",{
      headers:{Origin:fixture.url},form:{name:"Test Person"}
    });
    expect(response.ok()).toBe(true);
    const code = fixture.sent[0].text.match(/\b\d{6}\b/)[0];
    const now = Math.floor(Date.now()/1000);
    const nextPoll = Math.ceil(now/300)*300;
    await fixture.scheduled(nextPoll);
    expect(fixture.telegramEdits).toHaveLength(0);
    expect(fixture.telegramPhotos).toHaveLength(0);
    const sha = "b".repeat(40);
    fixture.githubCommits.unshift({sha,commit:{message:"Update <atlas>\nMore detail"}});
    fixture.githubComments.unshift({id:42,issue_url:"https://api.github.com/repos/xenuvu/webapp/issues/7",user:{login:"reader"},body:"A <useful> comment"});

    await fixture.scheduled(nextPoll+300);
    await fixture.scheduled(nextPoll+600);
    expect(fixture.telegramPhotos).toHaveLength(2);
    const photo=fixture.telegramPhotos[0];
    expect(photo.has("message_thread_id")).toBe(false);
    expect(photo.get("photo").type).toBe("image/png");
    expect(photo.get("caption")).toContain("Update &lt;atlas&gt;");
    expect(JSON.parse(photo.get("reply_markup")).inline_keyboard[0][0])
      .toEqual({text:"View commit on GitHub",url:"https://github.com/xenuvu/webapp/commit/"+sha});
    const comment=fixture.telegramPhotos[1];
    expect(comment.get("caption")).toContain("A &lt;useful&gt; comment");
    expect(JSON.parse(comment.get("reply_markup")).inline_keyboard[0][0])
      .toEqual({text:"View comment on GitHub",url:"https://github.com/xenuvu/webapp/issues/7#issuecomment-42"});
    await fixture.scheduled(nextPoll+1800);
    await fixture.scheduled(nextPoll+1860);
    expect(fixture.telegramEdits).toEqual([{
      chat_id:"-1001234567890", message_id:1, parse_mode:"HTML",
      text:"<b>Klangatlas · Class access</b>\n\n<s>"+code+"</s>\n\n<b>Expired</b>",
      reply_markup:{inline_keyboard:[]}
    }]);
  } finally { await fixture.stop(); }
});

test("Telegram routes GitHub photos and text fallback to the GitHub topic", async ({request}) => {
  const fixture = await startFixture({githubTopic:"42",telegramPhotoFails:true});
  try {
    const response = await request.post(fixture.url+"/access/request",{
      headers:{Origin:fixture.url},form:{name:"Test Person"}
    });
    expect(response.ok()).toBe(true);
    expect(fixture.telegramMessages[0]).not.toHaveProperty("message_thread_id");

    const nextPoll = Math.ceil(Date.now()/300000)*300;
    await fixture.scheduled(nextPoll);
    fixture.githubCommits.unshift({sha:"b".repeat(40),commit:{message:"Topic update"}});
    fixture.githubComments.unshift({id:42,issue_url:"https://api.github.com/repos/xenuvu/webapp/issues/7",user:{login:"reader"},body:"Topic comment"});
    await fixture.scheduled(nextPoll+300);

    expect(fixture.telegramPhotos.map(photo=>photo.get("message_thread_id"))).toEqual(["42","42"]);
    expect(fixture.telegramMessages.slice(1).map(message=>message.message_thread_id)).toEqual([42,42]);
  } finally { await fixture.stop(); }
});

test("Telegram admin commands require private pairing and independent per-user permissions", async ({page,browser}) => {
  const fixture=await startFixture();
  const headers={Origin:fixture.url};
  const post=(session,path,form={})=>session.post(fixture.url+"/admin/"+path,{headers,form,maxRedirects:0});
  const poll=()=>fixture.scheduled(Math.floor(Date.now()/1000));
  const delegate=await browser.newContext();
  async function login(view,alias) {
    await view.goto(fixture.url+"/admin");
    await view.getByLabel("Admin-Kürzel").fill(alias);
    await view.getByRole("button",{name:"Weiter",exact:true}).click();
    await view.getByRole("button",{name:"Code anfordern"}).click();
    const input=view.getByLabel("E-Mail-Code");
    await expect(input).toBeVisible();
    const code=fixture.sent.at(-1).text.match(/\b\d{6}\b/)[0];
    await input.pressSequentially(code);
    await view.getByRole("button",{name:"Anmelden",exact:true}).click();
    await expect(view.getByRole("heading",{name:"Willkommen, "+alias})).toBeVisible();
  }
  try {
    await login(page,"admin");
    const owner=page.request;
    expect(await post(owner,"add-user",{alias:"helper",email:"helper@example.invalid"})).toBeOK();
    const helper=await delegate.newPage();
    await login(helper,"helper");
    expect((await post(delegate.request,"telegram-permission",{alias:"helper",permission:"maintenance",enabled:"1"})).status()).toBe(403);
    await helper.getByRole("navigation",{name:"Verwaltungsbereiche"}).getByRole("button",{name:"Website & Zugang",exact:true}).click();
    await helper.getByRole("button",{name:"Telegram verbinden"}).click();
    const start=helper.getByRole("link",{name:"Telegram öffnen und Start tippen"});
    await expect(start).toBeVisible();
    const code=new URL(await start.getAttribute("href")).searchParams.get("start");
    expect(code).toMatch(/^[a-f0-9]{32}$/);

    fixture.telegramUpdate("/start "+code,{type:"supergroup"});
    await poll();
    expect(fixture.telegramMessages).toHaveLength(0);
    fixture.telegramUpdate("/start "+code);
    fixture.telegramUpdate("/start "+code,{id:654321});
    fixture.telegramUpdate("/offline 1");
    await poll();
    expect(fixture.telegramMessages.map(message=>message.text)).toEqual([
      "Telegram linked to Klangatlas as helper. Use /help to see your commands.",
      expect.stringContaining("expired"),expect.stringContaining("do not have permission")
    ]);

    expect(await post(owner,"telegram-permission",{alias:"helper",permission:"maintenance",enabled:"1"})).toBeOK();
    fixture.telegramUpdate("/offline 1",{username:"renamed_helper"});
    fixture.telegramUpdate("/msg Not permitted");
    await poll();
    expect((await owner.get(fixture.url+"/")).status()).toBe(503);
    expect((await owner.get(fixture.url+"/admin/data")).ok()).toBe(true);
    expect(fixture.telegramMessages.at(-1).text).toContain("do not have permission");
    expect(await post(owner,"resume",{minutes:"60"})).toBeOK();
    expect((await owner.get(fixture.url+"/")).status()).toBe(200);
    fixture.telegramUpdate("/offline");
    fixture.telegramUpdate("/online");
    await poll();
    expect((await owner.get(fixture.url+"/")).status()).toBe(503);
    expect(fixture.telegramMessages.at(-1).text).toContain("dashboard");
    expect(await post(owner,"resume",{minutes:"60"})).toBeOK();

    expect(await post(owner,"telegram-permission",{alias:"helper",permission:"messages",enabled:"1"})).toBeOK();
    fixture.telegramUpdate("/msg <Hello> everyone");
    await poll();
    await poll();
    const posts=fixture.telegramMessages.filter(message=>message.chat_id==="-1001234567890");
    expect(posts).toEqual([{chat_id:"-1001234567890",text:"Message from helper\n\n<Hello> everyone",link_preview_options:{is_disabled:true}}]);

    expect(await post(owner,"telegram-permission",{alias:"helper",permission:"messages",enabled:"0"})).toBeOK();
    fixture.telegramUpdate("/msg Permissions removed");
    await poll();
    expect(fixture.telegramMessages.at(-1).text).toContain("do not have permission");
    expect(await post(owner,"telegram-unlink",{alias:"helper"})).toBeOK();
    fixture.telegramUpdate("/offline");
    await poll();
    expect(fixture.telegramMessages.at(-1).text).toContain("Link your Telegram account");
    expect((await owner.get(fixture.url+"/")).status()).toBe(200);
  } finally { await delegate.close(); await fixture.stop(); }
});

test("Telegram status uses one topic message, edits changes, and replaces a deleted message", async ({request}) => {
  let editError="";
  const fixture=await startFixture({statusTopic:"33",statusEditResponse:()=>{
    if (!editError) return Response.json({ok:true});
    return Response.json({ok:false,error_code:400,description:editError},{status:400});
  }});
  const now=Math.floor(Date.now()/1000);
  const telegramStatus=()=>fixture.telegramMessages.filter(message=>message.message_thread_id===33);
  try {
    await fixture.scheduled(now);
    await fixture.scheduled(now+60);
    expect(telegramStatus()).toHaveLength(1);
    expect(telegramStatus()[0].text).toContain("<b>Class code</b> · Not requested");
    expect(telegramStatus()[0].reply_markup.inline_keyboard[0][0]).toEqual({
      text:"Open Klangatlas",url:"https://atlas.srjakob.com/"
    });
    expect(fixture.telegramEdits).toHaveLength(0);

    fixture.sqlite.prepare("INSERT INTO class_access (id,code_hash,session_token,expires) VALUES (1,'v2:fixture','current',?)").run(now+1700);
    await fixture.scheduled(now+120);
    expect(fixture.telegramEdits[0].text).toContain("Requested · sending");
    fixture.sqlite.exec("UPDATE class_access SET sent=1 WHERE id=1; DELETE FROM atlas_availability WHERE id=1");
    const visitor=fixture.sqlite.prepare("INSERT INTO atlas_logins (token,code_generation,name,signed_in,expires,revoked) VALUES (?,?,'Private name',?,?,?)");
    visitor.run("valid","current",now,now+1500,0);
    visitor.run("wrong-generation","old",now,now+600,0);
    visitor.run("expired","current",now,now,0);
    visitor.run("revoked","current",now,now+600,1);
    const admin=fixture.sqlite.prepare("INSERT INTO atlas_admin_sessions_v2 (digest,session_id,alias,signed_in,expires,revoked) VALUES (?,?,?,?,?,?)");
    admin.run("owner1","a","admin",now,now+1500,0);
    admin.run("owner2","b","admin",now,now+1500,0);
    admin.run("removed","c","removed",now,now+1500,0);
    admin.run("revoked-admin","d","admin",now,now+1500,1);

    await fixture.scheduled(now+180);
    const latest=fixture.telegramEdits.at(-1);
    expect(latest.message_id).toBe(1);
    expect(latest.text).toContain("<b>Website</b> · Offline");
    expect(latest.text).toContain("<b>Class code</b> · Active until ");
    expect(latest.text).not.toContain("Valid visitor logins");
    expect(latest.text).toContain("<b>Admins with active sessions</b> · admin");
    expect(latest.text).not.toMatch(/admin,|Private name|removed/);
    expect(telegramStatus()).toHaveLength(1);

    editError="Bad Request: message is not modified";
    await fixture.scheduled(now+1080);
    expect(telegramStatus()).toHaveLength(1);
    editError="Bad Request: message to edit not found";
    await fixture.scheduled(now+1980);
    expect(telegramStatus()).toHaveLength(2);
    expect(telegramStatus()[1].text).toContain("<b>Class code</b> · Expired");
    await fixture.scheduled(now+2040);
    expect(telegramStatus()).toHaveLength(2);
  } finally { await fixture.stop(); }
});

test("Telegram moves status to the shared channel and posts a new status after each commit only", async () => {
  const channel="-1009991234567";
  let firstDelete=true;
  const fixture=await startFixture({updatesChannel:channel,githubTopic:"42",statusTopic:"33",statusDeleteResponse:()=>{
    if (!firstDelete) return null;
    firstDelete=false;
    return Response.json({ok:false,error_code:503},{status:503});
  }});
  const nextPoll=Math.ceil(Date.now()/300000)*300;
  try {
    fixture.sqlite.exec("INSERT INTO telegram_status_messages (chat_id,topic_id,message_id,digest) VALUES ('-1001234567890',33,99,'old')");
    await fixture.scheduled(nextPoll);
    expect(fixture.telegramMessages[0].chat_id).toBe(channel);
    expect(fixture.telegramMessages[0]).not.toHaveProperty("message_thread_id");
    expect(fixture.telegramEdits).toEqual([{
      chat_id:"-1001234567890", message_id:99,
      text:"Klangatlas · The status now appears in a separate Telegram channel.",
      reply_markup:{inline_keyboard:[]}
    }]);

    fixture.githubCommits.unshift(
      {sha:"c".repeat(40),commit:{message:"Second commit"}},
      {sha:"b".repeat(40),commit:{message:"First commit"}}
    );
    fixture.githubComments.unshift({id:42,issue_url:"https://api.github.com/repos/xenuvu/webapp/issues/7",user:{login:"reader"},body:"Issue comment"});
    await fixture.scheduled(nextPoll+300);
    expect(fixture.telegramPosts.slice(1)).toEqual([
      expect.stringContaining("First commit"),expect.stringContaining("Klangatlas · Status"),
      expect.stringContaining("Second commit"),expect.stringContaining("Klangatlas · Status"),
      expect.stringContaining("Issue comment")
    ]);
    expect(fixture.telegramPhotos.every(photo=>photo.get("chat_id")===channel && !photo.has("message_thread_id"))).toBe(true);
    expect(fixture.telegramDeletes).toEqual([1,1,2].map(message_id=>({chat_id:channel,message_id})));
    expect(fixture.sqlite.prepare("SELECT count(*) AS pending FROM telegram_status_deletions").get().pending).toBe(0);

    fixture.sqlite.exec("DELETE FROM atlas_availability WHERE id=1");
    await fixture.scheduled(nextPoll+360);
    expect(fixture.telegramMessages).toHaveLength(3);
    expect(fixture.telegramEdits.at(-1)).toMatchObject({chat_id:channel,message_id:3,text:expect.stringContaining("Offline")});
  } finally { await fixture.stop(); }
});

test("Telegram publishes new issues and newly checked tasks once and delivers queued PDF", async () => {
  const fixture=await startFixture({githubTopic:"42"});
  const now=Math.floor(Date.now()/300000)*300;
  try {
    fixture.githubIssues.push({number:3,title:"Existing milestone",body:"- [ ] Review\n- [x] Already done",updated_at:"2026-12-17T00:00:00Z"},
      {number:5,title:"New legal issue",body:"- [ ] Ask teacher",updated_at:"2026-12-18T00:00:00Z"},
      {number:6,title:"Pull request",pull_request:{},body:"- [ ] Ignore"});
    fixture.sqlite.prepare("INSERT INTO telegram_github_streams (stream,cursor) VALUES (?,?)").run("community-document:issue-5",Buffer.from("%PDF-1.4 fixture").toString("base64"));
    await fixture.scheduled(now);
    expect(fixture.telegramPhotos.map(photo=>photo.get("caption"))).toEqual([expect.stringContaining("New legal issue")]);
    expect(fixture.telegramDocuments).toHaveLength(1);
    expect(fixture.telegramDocuments[0].get("message_thread_id")).toBe("42");
    expect(fixture.telegramDocuments[0].get("document").name).toBe("Klangatlas_Impressum_Datenschutz.pdf");
    fixture.githubIssues[0].body="- [x] Review\n- [x] Already done";
    fixture.githubIssues[0].updated_at="2026-12-18T00:05:00Z";
    fixture.githubIssues.push({number:7,title:"Another issue",body:"- [ ] Begin",updated_at:"2026-12-18T00:05:00Z"});
    await fixture.scheduled(now+300);
    expect(fixture.telegramPhotos.map(photo=>photo.get("caption"))).toEqual([
      expect.stringContaining("New legal issue"),expect.stringContaining("Checklist completed"),expect.stringContaining("Another issue")
    ]);
    await fixture.scheduled(now+600);
    expect(fixture.telegramPhotos).toHaveLength(3);
    expect(fixture.telegramDocuments).toHaveLength(1);
  } finally {await fixture.stop();}
});

test("Telegram refreshes an unchanged status timestamp after ten minutes", async () => {
  const fixture=await startFixture({statusTopic:"33"});
  const now=Math.floor(Date.now()/300000)*300;
  try {
    await fixture.scheduled(now);
    await fixture.scheduled(now+540);
    expect(fixture.telegramEdits).toHaveLength(0);
    await fixture.scheduled(now+600);
    expect(fixture.telegramEdits).toHaveLength(1);
    expect(fixture.telegramEdits[0].text).not.toBe(fixture.telegramMessages[0].text);
  } finally {await fixture.stop();}
});

test("assigned teacher access works independently from class codes and is revocable", async ({request})=>{
  const fixture=await startFixture({telegram:false});
  try {
    const enc=new TextEncoder(),key=await crypto.subtle.importKey("raw",enc.encode("local-assigned-fixture-key-never-used-outside-tests"),{name:"HMAC",hash:"SHA-256"},false,["sign"]);
    const code="135790", digest=Buffer.from(await crypto.subtle.sign("HMAC",key,enc.encode("assigned:v1:"+code))).toString("hex");
    const id="assigned:"+crypto.randomUUID();
    fixture.sqlite.prepare("INSERT INTO atlas_assigned_access(id,label,digest,expires) VALUES (?,?,?,?)").run(id,"Synthetic reviewer",digest,Math.floor(Date.now()/1000)+604800);
    const gate=await request.get(fixture.url+"/teacher");
    expect(await gate.text()).toContain("zugeteilten Code");
    expect(await gate.text()).not.toContain("Code anfordern");
    const wrong=await request.post(fixture.url+"/access/assigned",{headers:{Origin:fixture.url},form:{code:"000000"}});
    expect(wrong.status()).toBe(403);
    const res=await request.post(fixture.url+"/access/assigned",{headers:{Origin:fixture.url},form:{code}});
    expect(res.ok()).toBe(true);
    expect(fixture.sent).toHaveLength(0);
    const cookie=res.headers()["set-cookie"].split(";")[0];
    const headers={Cookie:cookie};
    expect((await request.get(fixture.url+"/audio/jig.mp3",{headers})).status()).toBe(200);
    expect(fixture.sqlite.prepare("SELECT name,ip_address,device,location FROM atlas_logins").get()).toEqual({name:"",ip_address:null,device:null,location:null});
    expect((await request.post(fixture.url+"/admin/assigned-remove",{headers:{Origin:fixture.url,...headers},form:{id}})).status()).toBe(403);
    fixture.sqlite.prepare("DELETE FROM atlas_assigned_access WHERE id=?").run(id);
    expect((await request.get(fixture.url+"/audio/jig.mp3",{headers})).status()).toBe(401);
  }finally{await fixture.stop();}
});
