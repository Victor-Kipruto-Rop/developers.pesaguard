import assert from "node:assert/strict";
import {pathToFileURL} from "node:url";
const base=process.env.TEST_ORIGIN??"http://127.0.0.1:3001";
assert.equal(new URL(base).hostname,"127.0.0.1");
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:"playwright");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:["--no-sandbox","--disable-dev-shm-usage"]});
try{
 for(const width of [320,504,768,1440]){
  const ctx=await browser.newContext({viewport:{width,height:950}}),page=await ctx.newPage(),errors=[];
  page.setDefaultTimeout(8000);page.on("pageerror",e=>errors.push(e.message));
  await ctx.route("**/*",r=>new URL(r.request().url()).origin===base?r.continue():(errors.push("Unexpected external request"),r.abort()));
  const b=(name,within=page)=>within.getByRole("button",{name,exact:true});
  await page.goto(base+"/settings/?section=profile");
  const profile=page.getByRole("region",{name:"Profile settings"});
  await profile.getByRole("heading",{name:"Connected accounts"}).waitFor();
  assert.deepEqual(await profile.getByRole("heading").allTextContents(),["Profile picture","Personal information","Connected accounts"]);
  assert.equal(await profile.locator(".st-panel").first().evaluate(e=>getComputedStyle(e).backgroundColor),await page.locator(".st-sidebar").evaluate(e=>getComputedStyle(e).backgroundColor));
  assert.equal(await profile.locator(".st-avatar").evaluate(e=>getComputedStyle(e).borderRadius),"12px");
  assert.equal(await profile.getByLabel("Email address").getAttribute("readonly"),"");
  assert.equal(await profile.getByText("Sample verified",{exact:true}).count(),1);
  await profile.getByText("Additional details",{exact:true}).click();
  assert(await profile.getByLabel("Phone number (optional)",{exact:true}).isVisible());
  let input=profile.getByLabel("Display name",{exact:true});
  assert(await b("Save changes",profile).isDisabled());
  const original=await input.inputValue();
  await input.fill("Discarded profile");
  await b("Cancel",profile).click();
  assert.equal(await input.inputValue(),original);
  await input.fill("Sample profile");
  await b("Save changes",profile).click();
  await page.getByText("Sample settings saved.",{exact:true}).waitFor();
  await page.reload();
  await profile.getByRole("heading",{name:"Profile picture"}).waitFor();
  await page.waitForFunction(()=>[...document.querySelectorAll("input")].some(e=>e.value==="Sample profile"));
  await b("Manage sign-in providers",profile).click();
  await page.waitForURL(/section=security/);
  const providers=page.getByRole("heading",{name:"Connected sign-in providers"});
  await providers.waitFor();
  await b("Connect sample Google").click();
  await b("Connect sample account",page.getByRole("dialog")).click();
  if(width<=700)await page.getByRole("combobox",{name:"Settings section",exact:true}).selectOption("profile");
  else await b("Profile",page.getByRole("navigation",{name:"Settings sections"})).click();
  await profile.getByText("Connected (sample)",{exact:true}).waitFor();
  const overflow=await page.evaluate(()=>({doc:document.documentElement.scrollWidth,nodes:[...document.querySelectorAll("body *")].filter(e=>e.getBoundingClientRect().right>innerWidth+2).slice(0,20).map(e=>[e.tagName,String(e.className),Math.round(e.getBoundingClientRect().right)])}));assert.equal(overflow.doc,width,JSON.stringify(overflow));
  assert.deepEqual(errors,[]);
  await ctx.close();console.log("Profile reference verified at "+width+"px");
 }
}finally{await browser.close();}
