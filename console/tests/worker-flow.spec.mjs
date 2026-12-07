import {test, expect} from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import {createServer} from "node:http";
import {once} from "node:events";
import {readFile, readdir} from "node:fs/promises";
import {DatabaseSync} from "node:sqlite";
import worker from "../../dist/server/index.js";

async function startFixture() {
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
    ATLAS_CLASS_EMAIL:"classes@example.invalid"
  };
  const sent = [];
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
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
  return {url:`http://127.0.0.1:${server.address().port}`,sent, stop:async()=>{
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
    await page.getByLabel("Dein Name").fill("Test Person");
    await page.getByRole("button",{name:"Code anfordern"}).click();
    await expect(page.getByLabel("Klassencode",{exact:true})).toBeVisible();
    expect(fixture.sent[0].to).toEqual(["classes@example.invalid"]);
    const classCode = fixture.sent[0].text.match(/\b\d{6}\b/)[0];
    const classInput = page.getByLabel("Klassencode",{exact:true});
    await classInput.evaluate((input, value)=>{
      const clipboardData = new DataTransfer();
      clipboardData.setData("text/plain", value);
      input.dispatchEvent(new ClipboardEvent("paste", {clipboardData,bubbles:true,cancelable:true}));
    },classCode.slice(0, 3) + " - " + classCode.slice(3));
    await expect(classInput).toHaveValue(classCode);
    await expect(page.locator('[data-slot="input-otp-slot"]')).toHaveText([...classCode]);
    await page.getByRole("button",{name:"Atlas öffnen"}).click();
    await expect(page.getByRole("heading",{name:"Irland klingt nach."})).toBeVisible();
    const canvas = page.locator(".scene-pixels");
    await expect.poll(()=>canvas.evaluate(node=>node.width)).toBeGreaterThan(300);
    await page.emulateMedia({reducedMotion:"reduce"});
    const still = await canvas.evaluate(node=>node.toDataURL());
    await canvas.evaluate(node=>node.parentElement.dispatchEvent(new PointerEvent("pointermove",{pointerType:"mouse",clientX:320,clientY:240})));
    await expect.poll(()=>canvas.evaluate(node=>node.toDataURL())).toBe(still);
    await page.emulateMedia({reducedMotion:"no-preference"});
    const crossing = page.locator("#ueberfahrt");
    await crossing.evaluate(element=>window.scrollTo({top:element.offsetTop+240,behavior:"instant"}));
    await expect.poll(()=>crossing.evaluate(element=>Number(element.style.getPropertyValue("--travel")))).toBeGreaterThan(.2);
    await page.locator("#station-3").evaluate(element=>element.scrollIntoView({block:"center",behavior:"instant"}));
    await expect(page.locator("#deck-window")).toHaveAttribute("data-station","2");
    await expect.poll(()=>page.locator(".deck-frame[data-active=true]").evaluate(image=>image.naturalWidth)).toBeGreaterThan(0);
    await expect.poll(async()=>await page.locator(".scroll-line i").evaluate(element=>getComputedStyle(element).transform)).not.toBe("matrix(0, 0, 0, 1, 0, 0)");
    await page.getByRole("button",{name:"Nächste Station"}).click();
    await expect(page.locator("#deck-window")).toHaveAttribute("data-station","3");
    await page.locator("#station-4").getByRole("button",{name:"Station öffnen"}).click();
    await expect(page.locator("audio")).toHaveAttribute("src","/audio/reel.mp3");
    const closeButton = page.getByRole("button",{name:"Schließen",exact:true});
    expect(await closeButton.evaluate(element=>{
      element.click();
      return element.closest("dialog").hasAttribute("data-closing");
    })).toBe(true);
    await expect(page.getByRole("dialog")).toBeHidden();
    await page.getByRole("button",{name:"Suchaufgabe",exact:true}).click();
    await page.getByLabel("Abfahrt").selectOption("Cobh");
    await page.getByLabel("Ankunft").selectOption("Ellis Island");
    await page.getByRole("button",{name:"Antwort prüfen"}).click();
    await expect(page.getByRole("dialog").getByRole("status")).toContainText("Richtig.");
    await page.keyboard.press("Escape");
    await page.getByRole("button",{name:"Einstellungen",exact:true}).click();
    await page.getByLabel("Animationen").selectOption("off");
    await page.getByLabel("Pixelhintergrund").selectOption("off");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-motion","off");
    await expect(page.locator("html")).toHaveAttribute("data-atlas-pixels","off");
    await page.setViewportSize({width:360,height:770});
    await page.keyboard.press("Escape");
    await page.locator("#deck-window").focus();
    await page.keyboard.press("ArrowRight");
    await expect(page.locator("#deck-window")).toHaveAttribute("data-station","1");
    await expect(page.locator("#station-2")).toBeVisible();
    await expect(page.locator("#station-1")).toBeHidden();
    const viewport = page.locator(".embla__viewport");
    await viewport.scrollIntoViewIfNeeded();
    const box = await viewport.boundingBox();
    await page.mouse.move(box.x + box.width * .8, box.y + box.height * .5);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * .18, box.y + box.height * .5, {steps: 12});
    await page.mouse.up();
    await expect(page.locator("#deck-window")).toHaveAttribute("data-station","2");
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
    expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(321);
    await page.getByLabel("Admin-Kürzel").fill("admin");
    await page.getByRole("button",{name:"Weiter",exact:true}).click();
    await expect(page.getByRole("button",{name:"Code anfordern"})).toBeVisible();
    await page.getByRole("button",{name:"Code anfordern"}).click();
    await expect(page.getByLabel("E-Mail-Code")).toBeVisible();
    expect(fixture.sent[0].to).toEqual(["owner@example.invalid"]);
    const accessibility = await new AxeBuilder({page}).withTags(["wcag2a","wcag2aa","wcag21a","wcag21aa"]).analyze();
    expect(accessibility.violations).toEqual([]);
    const adminCode = fixture.sent[0].text.match(/\b\d{6}\b/)[0];
    const adminInput = page.getByLabel("E-Mail-Code");
    await adminInput.pressSequentially(adminCode.slice(0, 3));
    await expect(page.locator('[data-slot="input-otp-slot"]')).toHaveText([...adminCode.slice(0, 3), "", "", ""]);
    await expect(page.locator('[data-slot="input-otp-slot"]').nth(3)).toHaveAttribute("data-active", "true");
    await adminInput.pressSequentially(adminCode.slice(3));
    await page.getByRole("button",{name:"Anmelden",exact:true}).click();
    await expect(page.getByRole("heading",{name:"Willkommen, admin"})).toBeVisible();
    await page.getByRole("button",{name:"Navigation öffnen"}).click();
    await page.getByRole("button",{name:"Admin-Konten",exact:true}).click();
    await page.getByRole("button",{name:"Konto hinzufügen"}).click();
    await page.getByLabel("Kürzel",{exact:true}).fill("assistenz");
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
