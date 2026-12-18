import assert from "node:assert/strict";
import {pathToFileURL} from "node:url";
const base=process.env.TEST_ORIGIN??"http://127.0.0.1:3001";
assert.equal(new URL(base).hostname,"127.0.0.1");
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:"playwright");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:["--no-sandbox","--disable-dev-shm-usage"]});
const portal="https://developers.pesaguard.co.ke";
const destinations={
 "Change password":portal+"/?page=account-settings",
 "Reset password":portal+"/forgot-password",
 "Set up or manage MFA":portal+"/?page=security-center",
};
try{
 for(const width of [320,768,1440]){
  const ctx=await browser.newContext({viewport:{width,height:900}});
  const p=await ctx.newPage(),errors=[],opened=[];
  p.on("pageerror",e=>errors.push(e.message));
  await ctx.route("**/*",async r=>{
   const url=r.request().url();
   if(new URL(url).origin===base)return r.continue();
   if(Object.values(destinations).includes(url)&&r.request().isNavigationRequest()){
    opened.push(url);
    return r.fulfill({status:200,contentType:"text/html",body:"<h1>Verified link destination (intercepted)</h1>"});
   }
   errors.push(url);return r.abort();
  });
  await p.goto(base+"/settings/?section=security");
  await p.getByRole("heading",{name:"Connected sign-in providers"}).waitFor();
  assert.equal(await p.locator('input[type=password],input[autocomplete=one-time-code]').count(),0);
  for(const [name,url] of Object.entries(destinations)){
   const a=p.getByRole("link",{name,exact:true});
   assert.equal(await a.getAttribute("href"),url);
   assert.equal(await a.getAttribute("target"),"_blank");
   assert.equal(await a.getAttribute("rel"),"noopener noreferrer");
   await a.focus();
   const [tab]=await Promise.all([ctx.waitForEvent("page"),p.keyboard.press("Enter")]);
   await tab.getByRole("heading",{name:"Verified link destination (intercepted)"}).waitFor();
   assert.equal(tab.url(),url);assert.equal(await tab.evaluate(()=>window.opener),null);await tab.close();
  }
  assert.deepEqual(opened,Object.values(destinations));assert.deepEqual(errors,[]);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth),width);
  await ctx.close();console.log("Account Security handoff verified at "+width+"px");
 }
}finally{await browser.close();}
