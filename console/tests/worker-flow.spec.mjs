import {test, expect} from "@playwright/test";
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
    const canvas = page.locator(".scene-pixels");
    await expect.poll(()=>canvas.evaluate(node=>node.width)).toBeGreaterThan(300);
    const still = await canvas.evaluate(node=>node.toDataURL());
    await page.mouse.move(400,340);
    await expect.poll(()=>canvas.evaluate(node=>node.toDataURL())).not.toBe(still);
    await page.emulateMedia({reducedMotion:"reduce"});
    await expect.poll(()=>canvas.evaluate(node=>node.toDataURL())).toBe(still);
    await page.getByLabel("Dein Name").fill("Test Person");
    await page.getByRole("button",{name:"Code anfordern"}).click();
    await expect(page.getByLabel("Klassencode",{exact:true})).toBeVisible();
    expect(fixture.sent[0].to).toEqual(["classes@example.invalid"]);
    await page.getByLabel("Klassencode",{exact:true}).fill(fixture.sent[0].text.match(/\b\d{6}\b/)[0]);
    await page.getByRole("button",{name:"Atlas öffnen"}).click();
    await expect(page.getByRole("heading",{name:"Von Irland über den Atlantik."})).toBeVisible();
    await page.getByRole("button",{name:/Hafen von New York Ellis Island/}).click();
    await expect(page.getByRole("button",{name:"Atlantik",exact:true})).toHaveAttribute("aria-pressed","true");
    await page.getByRole("button",{name:"Station und Hörbeispiel"}).click();
    await expect(page.locator("audio")).toHaveAttribute("src","/audio/reel.mp3");
    await page.getByRole("button",{name:"Schließen",exact:true}).click();
    await page.getByRole("button",{name:"Suchaufgabe",exact:true}).click();
    await page.getByLabel("Abfahrt").selectOption("Cobh");
    await page.getByLabel("Ankunft").selectOption("Ellis Island");
    await page.getByRole("button",{name:"Antwort prüfen"}).click();
    await expect(page.getByRole("status")).toContainText("Richtig.");
    await page.keyboard.press("Escape");
    await page.getByRole("button",{name:"Einstellungen",exact:true}).click();
    await page.getByLabel("Animationen").selectOption("off");
    await page.getByLabel("Pixelhintergrund").selectOption("off");
    await page.reload();
    await expect(page.locator("html")).toHaveAttribute("data-motion","off");
    await expect(page.locator("html")).toHaveAttribute("data-atlas-pixels","off");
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
    await page.getByLabel("E-Mail-Code").fill(fixture.sent[0].text.match(/\b\d{6}\b/)[0]);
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
  } finally { await fixture.stop(); }
});
