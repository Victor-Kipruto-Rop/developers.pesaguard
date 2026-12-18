import assert from "node:assert/strict";
import {pathToFileURL} from "node:url";
const base=process.env.TEST_ORIGIN??"http://127.0.0.1:3001";
assert.equal(new URL(base).hostname,"127.0.0.1");
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:"playwright");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:["--no-sandbox","--disable-dev-shm-usage"]});
const docs="https://docs.pesaguard.co.ke",status="https://status.pesaguard.co.ke/";
const expected={"Documentation":docs+"/","API reference":docs+"/api-reference/","Changelog":docs+"/changelog/","API status":status};
const attrs=async(a,url)=>{
 await a.waitFor();
 assert.equal(await a.getAttribute("href"),url);
 assert.equal(await a.getAttribute("target"),"_blank");
 assert.deepEqual((await a.getAttribute("rel")).split(/\s+/).sort(),["noopener","noreferrer"]);
 assert(!new URL(url).search,"Public links must not contain credentials or workspace data");
};
try{
 for(const width of [320,768,1440]){
  const ctx=await browser.newContext({viewport:{width,height:970}}), outside=[], intercepted=[], errors=[];
  await ctx.route("**/*",async route=>{
   const url=route.request().url();
   if(new URL(url).origin===base)return route.continue();
   if(Object.values(expected).includes(url)&&route.request().isNavigationRequest()){
    intercepted.push(url);
    return route.fulfill({status:200,contentType:"text/html",body:"<!doctype html><title>Resource destination</title><h1>Resource destination</h1>"});
   }
   outside.push(url);await route.abort();
  });
  const page=await ctx.newPage();page.on("pageerror",e=>errors.push(e.message));page.on("console",m=>{if(m.type()==="error")errors.push(m.text());});
  await page.goto(base);
  for(const [label,url] of Object.entries(expected)){
   if(width<1024)await page.getByRole("button",{name:"Open navigation"}).click();
   const nav=page.getByRole("navigation",{name:"Dashboard navigation"}).filter({visible:true});
   const a=nav.getByRole("link",{name:label,exact:true});
   await attrs(a,url);
   assert.equal(await a.getAttribute("aria-current"),null);
   assert.equal(await a.locator("svg.resource-arrow").count(),1);
   assert.equal(await a.locator("svg").count(),2);
   await a.focus();
   const [popup]=await Promise.all([ctx.waitForEvent("page"),page.keyboard.press("Enter")]);
   await popup.getByRole("heading",{name:"Resource destination",exact:true}).waitFor();
   assert.equal(popup.url(),url);
   assert.equal(await popup.evaluate(()=>window.opener),null);
   assert.equal(page.url(),base+"/");
   await popup.close();
  }
  assert.deepEqual(intercepted,Object.values(expected));
  if(width>=1024)await attrs(page.locator("header.topbar").getByRole("link",{name:"Docs",exact:true}),expected.Documentation);
  else {await page.getByRole("button",{name:"More actions",exact:true}).click();await attrs(page.getByRole("menuitem",{name:"Documentation",exact:true}),expected.Documentation);await page.keyboard.press("Escape");}
  await attrs(page.getByRole("link",{name:"View live status page",exact:true}),status);
  await page.keyboard.press("Control+k");
  const search=page.getByRole("dialog",{name:"Search workspace"});
  await search.getByRole("textbox",{name:"Search pages"}).fill("changelog");
  await attrs(search.getByRole("link",{name:/Changelog/}),expected.Changelog);
  await page.keyboard.press("Escape");
  await page.goto(base+"/playground/");
  await attrs(page.getByRole("link",{name:"Authentication guide",exact:true}),docs+"/api/authentication");
  await page.goto(base+"/sdks/");
  await attrs(page.getByRole("link",{name:"View documentation",exact:true}),docs+"/sdks/");
  await attrs(page.getByRole("link",{name:"View webhook examples",exact:true}),docs+"/webhooks/");
  await page.goto(base+"/events/");
  await attrs(page.getByRole("link",{name:"View documented webhook events",exact:true}),docs+"/webhooks/event-catalog");
  await page.goto(base+"/usage/");
  await attrs(page.getByRole("link",{name:"API rate-limit documentation",exact:true}),docs+"/api/rate-limits");
  await page.goto(base+"/logs/");
  await page.getByRole("button",{name:"View request req_3a7f46"}).click();
  await attrs(page.getByRole("dialog").getByRole("link",{name:"Troubleshooting resources"}),docs+"/api/rate-limits");
  await page.goto(base+"/errors/");
  await page.getByRole("button",{name:/View issue rate_limit_exceeded/}).first().click();
  const drawer=page.getByRole("dialog",{name:"rate_limit_exceeded",exact:true});
  await drawer.getByRole("tab",{name:"Troubleshooting"}).click();
  await attrs(drawer.getByRole("link",{name:"API reference",exact:true}),expected["API reference"]);
  for(const path of ["/docs/","/reference/","/changelog/","/status/"]){
   const res=await ctx.request.get(base+path);
   assert.equal(res.status(),404,path+" must not be a duplicate local page");
  }
  assert.deepEqual(outside,[]);assert.deepEqual(errors,[]);await ctx.close();
  console.log(`Resources: ${width}px passed`);
 }
}finally{await browser.close();}
