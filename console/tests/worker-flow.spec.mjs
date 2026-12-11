import {test, expect} from "@playwright/test";
import {createServer} from "node:http";
import {once} from "node:events";
import {readFile, readdir} from "node:fs/promises";
import {DatabaseSync} from "node:sqlite";
import worker from "../../dist/server/index.js";

async function startFixture({telegram = true, telegramFails = false} = {}) {
  const sqlite = new DatabaseSync(":memory:");
  const migrations = new URL("../../drizzle/", import.meta.url);
  for (const name of (await readdir(migrations)).filter(name=>name.endsWith(".sql")).sort()) {
    sqlite.exec(await readFile(new URL(name,migrations),"utf8"));
  }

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
    ATLAS_ADMIN_EMAIL:"owner@example.invalid",
    ATLAS_MAIL_FROM:"sender@example.invalid",
    ATLAS_CLASS_EMAIL:"classes@example.invalid",
    ...(telegram ? {TELEGRAM_BOT_TOKEN:"123:fixture-token",TELEGRAM_CHAT_ID:"-1001234567890"} : {})
  };
  const sent = [];
  const telegramMessages = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (url === "https://api.telegram.org/bot123:fixture-token/sendMessage") {
      expect(init.redirect).toBe("manual");
      telegramMessages.push(JSON.parse(init.body));
      return Response.json({ok:!telegramFails}, {status:telegramFails ? 503 : 200});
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
  return {url:`http://127.0.0.1:${server.address().port}`,sent, telegramMessages, stop:async()=>{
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
    await page.getByLabel("Dein Name").fill("Test Person");
    await page.getByRole("button",{name:"Code anfordern"}).click();
    await expect(page.getByLabel("Klassencode",{exact:true})).toBeVisible();
    expect(fixture.sent[0].to).toEqual(["classes@example.invalid"]);
    const classCode = fixture.sent[0].text.match(/\b\d{6}\b/)[0];
    expect(fixture.telegramMessages).toEqual([{
      chat_id:"-1001234567890",
      text:expect.stringMatching(new RegExp("^Klangatlas-Klassencode: " + classCode + "\\nGültig bis \\d{2}:\\d{2} Uhr"))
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
  const fixture = await startFixture();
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
    expect(fixture.telegramMessages[1]).toEqual(fixture.telegramMessages[0]);
    expect(fixture.sent).toHaveLength(2);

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
  const fixture = await startFixture({telegramFails:true});
  try {
    const send = () => request.post(fixture.url+"/access/request", {
      headers:{Origin:fixture.url},
      form:{name:"Test Person"}
    });
    expect((await send()).ok()).toBe(true);
    expect((await send()).ok()).toBe(true);
    expect(fixture.sent).toHaveLength(1);
    expect(fixture.telegramMessages).toHaveLength(1);
    const code = fixture.sent[0].text.match(/\b\d{6}\b/)[0];
    const verify = await request.post(fixture.url+"/access/verify", {
      headers:{Origin:fixture.url},
      form:{name:"Test Person", code}
    });
    expect(verify.ok()).toBe(true);
  } finally { await fixture.stop(); }
});
