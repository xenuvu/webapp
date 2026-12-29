import {test,expect} from "@playwright/test";
function fixture(owner=true){const t=Math.floor(Date.now()/1000),today=new Date().toISOString().slice(0,10);return{paused:false,onlineUntil:t+3600,publicDnsState:"present",views:17,analytics:{today,days:[{day:today,page_views:17}]},code:{sent:1,revealable:1,expires:t+1200},me:{alias:"testadmin",owner,session_id:"current"},logins:[{session_id:"visitor-1",name:"Testbesucher",device:"Desktop · Firefox",ip_address:"192.0.2.1",location:"Berlin, Germany",geo_lat:52.5,geo_lon:13.5,signed_in:t-120,expires:t+3600,revoked:0,active:1}],adminSessions:[{session_id:"current",alias:"testadmin",device:"Desktop",location:"Munich, Germany",geo_lat:48,geo_lon:11.5,signed_in:t-300,expires:t+3600,revoked:0,active:1}],admins:owner?[{alias:"example",email:"example@example.invalid"}]:[]}}
async function setup(page,owner=true){const data=fixture(owner);const errors=[];const posts=[];page.on("pageerror",error=>errors.push(error.message));await page.route("**/admin/data",r=>r.fulfill({json:data}));await page.route("**/admin/*",async r=>{const url=new URL(r.request().url());if(r.request().method()!=="POST")return r.fallback();const action=url.pathname.split("/").pop();posts.push(action);if(action==="reveal-code")return r.fulfill({json:{code:"012345",expires:data.code.expires}});if(action==="pause"){data.paused=true;data.onlineUntil=0;data.publicDnsState="absent"}if(action==="resume"){data.paused=false;data.onlineUntil=Math.floor(Date.now()/1000)+3600;data.publicDnsState="present"}if(action==="revoke-session"){data.logins[0].active=0;data.logins[0].revoked=1}return r.fulfill({json:{message:"Testaktion bestätigt."}})});await page.goto("/admin");await expect(page.getByRole("heading",{name:"Willkommen, testadmin",exact:true})).toBeVisible();return{errors,posts,data}}
async function navigate(page,name){await page.getByRole("button",{name,exact:true}).first().click()}
test("desktop dashboard, real chart, anonymous visitors, offline control and search",async({page})=>{const {errors,posts}=await setup(page);await expect(page.getByText("Aufrufe heute",{exact:true})).toBeVisible();await navigate(page,"Analytics");await expect(page.getByRole("heading",{name:"Nutzung im Zeitverlauf"})).toBeVisible();await expect(page.locator(".chart svg").first()).toBeVisible();await expect.poll(()=>page.locator(".recharts-cartesian-axis-tick-value").first().evaluate(node=>getComputedStyle(node).fill)).toMatch(/^(?!rgb\(0, 0, 0\)$).+/);await expect(page.getByRole("button",{name:"Login-Karte",exact:true})).toHaveCount(0);await navigate(page,"Besucher");await expect(page.getByText("Anonymer Besuch",{exact:true})).toBeVisible();await expect(page.getByText("Testbesucher",{exact:true})).toHaveCount(0);await page.getByRole("textbox",{name:"Sitzungen suchen"}).fill("unbekannter");await expect(page.getByText("Keine passenden Sitzungen")).toBeVisible();await page.getByRole("textbox",{name:"Sitzungen suchen"}).fill("");await page.getByRole("button",{name:"Beenden",exact:true}).click();await expect(page.getByRole("dialog")).toBeVisible();await page.getByRole("button",{name:"Bestätigen",exact:true}).click();await expect.poll(()=>posts.includes("revoke-session")).toBeTruthy();await expect(page.getByText("Testaktion bestätigt.")).toBeVisible();await navigate(page,"Website & Zugang");await page.getByRole("switch",{name:"Website online"}).click();await page.getByRole("button",{name:"Bestätigen",exact:true}).click();await expect.poll(()=>posts.includes("pause")).toBeTruthy();await expect(page.getByRole("switch",{name:"Website online"})).not.toBeChecked();await expect(page.getByText("Öffentlicher DNS-Eintrag entfernt. DNS-Caches können kurz nachwirken.")).toBeVisible();await page.getByRole("button",{name:"QR-Code",exact:true}).click();await expect(page.getByRole("link",{name:"atlas.srjakob.com",exact:true})).toBeVisible();await page.keyboard.press("Escape");await page.getByRole("button",{name:"Suchen",exact:true}).click();await expect(page.getByPlaceholder("Bereich oder Aktion suchen…")).toBeVisible();await page.keyboard.press("Escape");expect(errors).toEqual([])});
test("delegated admins cannot see accounts",async({page})=>{const {errors}=await setup(page,false);await expect(page.getByRole("button",{name:"Admin-Konten",exact:true})).toHaveCount(0);expect(errors).toEqual([])});
test("mobile renders without document overflow",async({page})=>{await page.setViewportSize({width:390,height:844});const{errors}=await setup(page);await expect(page.getByRole("heading",{name:"Willkommen, testadmin",exact:true})).toBeVisible();expect(await page.evaluate(()=>document.documentElement.scrollWidth)).toBeLessThanOrEqual(391);expect(errors).toEqual([])});

test("owner code display, inverted QR and appearance controls",async({page})=>{
 const {errors,posts}=await setup(page);
 await navigate(page,"Website & Zugang");
 await expect(page.getByRole("button",{name:"Code anzeigen"})).toBeEnabled();
 await page.getByRole("button",{name:"Code anzeigen"}).click();
 await expect(page.getByLabel("Aktueller Klassencode",{exact:true})).toHaveText("012345");
 await expect.poll(()=>posts.includes("reveal-code")).toBeTruthy();
 await page.getByRole("button",{name:"Ausblenden"}).click();
 await expect(page.getByLabel("Aktueller Klassencode",{exact:true})).toHaveCount(0);
 await page.getByRole("button",{name:"QR-Code",exact:true}).click();
 await expect(page.getByRole("switch",{name:"Invertierter QR-Code"})).toBeChecked();
 await page.getByRole("switch",{name:"Invertierter QR-Code"}).click();
 await expect(page.getByRole("switch",{name:"Invertierter QR-Code"})).not.toBeChecked();
 const exitMotion = await page.getByRole("dialog").evaluate(dialog=>new Promise(resolve=>{
   const timeout = setTimeout(()=>resolve(false),1500);
   dialog.addEventListener("animationstart",event=>{
     if (event.target!==dialog || event.animationName!=="panel-out") return;
     clearTimeout(timeout);
     resolve(true);
   });
   dialog.querySelector('button[aria-label="Schließen"]').click();
 }));
 expect(exitMotion).toBe(true);
 await expect(page.getByRole("dialog")).toBeHidden();
 await expect(page.getByRole("button",{name:"QR-Code",exact:true})).toBeFocused();
 await navigate(page,"Darstellung");
 await page.getByRole("button",{name:"Türkis",exact:true}).click();
 await expect(page.locator("html")).toHaveAttribute("data-console-accent","teal");
 const background = page.getByRole("switch",{name:"Animierter Hintergrund"});
 await expect(background).not.toBeChecked();
 await background.click();
 await expect(page.locator(".work-hero")).toHaveAttribute("data-background","true");
 await page.reload();
 await expect(page.locator("html")).toHaveAttribute("data-console-accent","teal");
 expect(errors).toEqual([]);
});
test("delegated admins cannot reveal classroom code",async({page})=>{
 const {errors,posts}=await setup(page,false);
 await navigate(page,"Website & Zugang");
 await expect(page.getByRole("button",{name:"Code anzeigen"})).toHaveCount(0);
 expect(posts).not.toContain("reveal-code");expect(errors).toEqual([]);
});

test("pixel settings and startup preferences survive reload", async ({page}) => {
  await page.setViewportSize({width: 320, height: 760});
  const {errors} = await setup(page);
  await page.getByRole("button", {name: "Navigation öffnen"}).click();
  await navigate(page, "Darstellung");
  await page.getByRole("switch", {name: "Animierter Hintergrund"}).click();
  await page.getByLabel("Pixelmuster").selectOption("grid");
  await page.getByRole("switch", {name: "Mausreaktion"}).click();
  await page.getByLabel("Startansicht").selectOption("analytics");
  await page.getByLabel("Aktualisierungsintervall").selectOption("60");
  await expect(page.locator(".work-hero")).toHaveAttribute("data-pattern", "grid");
  await expect(page.locator(".work-hero")).toHaveAttribute("data-pointer", "false");
  expect(await page.evaluate(() => {
    const scroller = document.documentElement;
    return scroller.scrollWidth <= scroller.clientWidth + 1;
  })).toBe(true);
  await page.reload();
  await expect(page.getByRole("heading", {name: "Analytics", exact: true}).last()).toBeVisible();
  await expect(page.getByRole("switch",{name:"Live (60 s)"})).toBeVisible();
  await expect(page.locator(".work-hero")).toHaveAttribute("data-pattern", "grid");
  await expect(page.locator(".work-hero")).toHaveAttribute("data-pointer", "false");
  expect(errors).toEqual([]);
});

test("command menu runs keyboard actions and dashboard modules persist", async ({page}) => {
  const {errors} = await setup(page);
  await expect(page.locator(".account-avatar")).toBeVisible();
  await page.keyboard.press("Control+k");
  await page.getByRole("combobox",{name:"Bereich oder Aktion suchen"}).fill("darstellung");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading",{name:"Dashboard-Module"})).toBeVisible();
  const materials = page.getByRole("group",{name:"Oberfläche",exact:true});
  await materials.getByRole("radio",{name:/Matt/}).focus();
  await page.keyboard.press("ArrowRight");
  await expect(materials.getByRole("radio",{name:/Glas Getönte/})).toBeChecked();
  await materials.getByRole("radio",{name:/Aurora/}).check();
  await expect(page.locator("html")).toHaveAttribute("data-material","aurora");
  await page.getByRole("switch",{name:"Kennzahlen anzeigen"}).click();
  await page.getByRole("switch",{name:"Letzte Anmeldungen anzeigen"}).click();
  await page.getByLabel("Standardzeitraum").selectOption("30");
  await page.getByRole("button",{name:"Navigation verdichten"}).click();
  await navigate(page,"Dashboard");
  await expect(page.getByText("Aufrufe heute",{exact:true})).toHaveCount(0);
  await expect(page.getByRole("heading",{name:"Letzte Anmeldungen"})).toHaveCount(0);
  await expect(page.getByRole("combobox",{name:"Zeitraum"})).toHaveValue("30");
  await page.reload();
  await expect(page.locator(".console-layout")).toHaveAttribute("data-rail","true");
  await expect(page.locator("html")).toHaveAttribute("data-material","aurora");
  await expect(page.getByText("Aufrufe heute",{exact:true})).toHaveCount(0);
  expect(errors).toEqual([]);
});
