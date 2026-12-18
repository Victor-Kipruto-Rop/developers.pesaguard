import assert from "node:assert/strict";
import { pathToFileURL } from "node:url";
const origin=process.env.TEST_ORIGIN || "http://127.0.0.1:4326";
assert.equal(new URL(origin).hostname,"127.0.0.1");
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:"playwright");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:["--no-sandbox","--disable-dev-shm-usage"]});
const outside=[];
try {
 for (const width of [320,768,1024,1440]) {
  const ctx=await browser.newContext({viewport:{width,height:1180},reducedMotion:"reduce",permissions:["clipboard-read","clipboard-write"]});
  await ctx.route("**/*", async r=>{if(new URL(r.request().url()).origin===origin)return r.continue();outside.push(r.request().url());await r.abort()});
  const page=await ctx.newPage();const errors=[];page.on("pageerror",e=>errors.push(e.message));
  await page.goto(origin);
  await page.getByRole("heading",{name:"Welcome back"}).waitFor();
  assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
  assert.equal(await page.getByRole("heading",{name:"API usage"}).count(),1);
  assert.equal(await page.getByRole("table").count(),1);
  if(width===1440&&process.env.TEST_SCREENSHOT)await page.screenshot({path:process.env.TEST_SCREENSHOT,fullPage:true});
  if(width>=1024) {
   await page.getByRole("button",{name:/Select workspace/}).click();
   await page.getByRole("dialog").getByRole("heading",{name:"Switch workspace"}).waitFor();
   await page.getByRole("dialog").getByRole("button",{name:"Acme Inc"}).click();
  }
  await page.getByRole("tab",{name:"Python"}).click();
  await page.getByText("import requests",{exact:true}).waitFor();
  await page.getByRole("button",{name:"Copy",exact:true}).click();
  await page.getByText("Copied",{exact:true}).waitFor();
  await page.keyboard.press("Control+k");
  const dialog=page.getByRole("dialog");
  await dialog.getByRole("textbox",{name:"Search pages"}).fill("it_123");
  await dialog.getByRole("button",{name:/GET \/v1\/items\/it_123/}).waitFor();
  await dialog.getByRole("textbox",{name:"Search pages"}).fill("changelog");
  await dialog.getByRole("button",{name:/Changelog/}).click();
  await page.getByRole("heading",{name:"Changelog",exact:true,level:1}).waitFor();
  if(width<1024)await page.getByRole("button",{name:"Open navigation"}).click();
  const navigation=page.getByRole("navigation",{name:"Dashboard navigation"}).filter({visible:true});
  await navigation.getByRole("link",{name:"API keys",exact:true}).click();
  await page.getByLabel("Key name").fill("Synthetic integration");
  await page.getByRole("button",{name:"Create key",exact:true}).click();
  await page.getByRole("dialog").getByText(/^demo_test_/).waitFor();
  await page.getByRole("button",{name:"Close dialog"}).click();
  await page.getByRole("cell",{name:"Synthetic integration",exact:true}).waitFor();
  if(width<1024)await page.getByRole("button",{name:"Open navigation"}).click();
  await navigation.getByRole("link",{name:"Webhooks",exact:true}).click();
  await page.getByLabel("HTTPS destination").fill("https://example.invalid/webhook");
  await page.getByRole("button",{name:"Select all",exact:true}).click();
  assert.equal(await page.getByRole("checkbox",{checked:true}).count(),4);
  await page.getByRole("checkbox",{name:"item.updated",exact:true}).uncheck();
  await page.getByRole("button",{name:"Register endpoint"}).click();
  await page.getByRole("dialog").getByText(/^whsec_demo_/).waitFor();
  await page.getByRole("button",{name:"Close dialog"}).click();
  await page.getByRole("button",{name:"Retry delivery"}).click();
  await page.getByText("1 simulated retry attempts").waitFor();
  await page.getByRole("button",{name:"Go live",exact:true}).click();
  await page.getByRole("button",{name:"View Live mode",exact:true}).click();
  await page.getByText("No endpoints are registered here.").waitFor();
  assert(await page.getByRole("button",{name:"Register endpoint"}).isDisabled());
  await page.goto(origin+"/playground/");
  await page.getByText("Switch to Test mode to use the simulator.",{exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  await ctx.close();
 }
 assert.deepEqual(outside,[]);
 console.log("Passed at 320, 768, 1024 and 1440 px: routes, navigation drawer, keyboard search, code copy, keys, webhook selection, retry and Live isolation.");
} finally{await browser.close();}
