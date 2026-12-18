import assert from "node:assert/strict";
import {pathToFileURL} from "node:url";
const base=process.env.TEST_ORIGIN??"http://127.0.0.1:3436";
assert.equal(new URL(base).hostname,"127.0.0.1");
const {chromium}=await import(pathToFileURL(process.env.PLAYWRIGHT_MODULE).href);
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:["--no-sandbox","--disable-dev-shm-usage"]});
const state="S".repeat(43),grant="G".repeat(43),browserKey="B".repeat(43);
const fixture=async(available,mode,callbackMatches=true)=>{
 const c=await browser.newContext({viewport:{width:390,height:860}});const p=await c.newPage();let calls=[];
 if(mode)await c.addInitScript(({mode,state,browserKey,callbackMatches})=>{
  if(location.pathname==="/auth/provider")sessionStorage.setItem("pesaguard.linked-sign-in.pending.v1",
   JSON.stringify({provider:"GITHUB",mode,browser:browserKey,state:callbackMatches?state:"Z".repeat(43),at:Date.now()}));
 },{mode,state,browserKey,callbackMatches});
 await c.route("**/*",async r=>{
  const req=r.request(),u=new URL(req.url());
  if(u.origin===base)return r.continue();
  if(u.hostname==="fonts.googleapis.com"||u.hostname==="fonts.gstatic.com")return r.fulfill({status:200,body:""});
  if(u.hostname==="github.com"&&u.pathname==="/login/oauth/authorize")return r.fulfill({status:200,contentType:"text/html",body:"<h1>GitHub authorization fixture</h1>"});
  if(u.hostname!=="api.developers.pesaguard.co.ke")throw new Error("Unexpected outbound request");
  const route=u.pathname,path="/api/v1/auth/linked-sign-in";
  if(req.method()==="OPTIONS")return r.fulfill({status:204,headers:{"access-control-allow-origin":base,"access-control-allow-headers":"*","access-control-allow-methods":"GET,POST,OPTIONS"}});
  if(route.startsWith(path))calls.push({route,body:req.postDataJSON()});
  let data=null,status=200;
  if(route===path+"/providers")data=available?["GITHUB","GOOGLE"]:[];
  else if(route===path+"/start")data={authorizationUrl:"https://github.com/login/oauth/authorize?state="+state};
  else if(route===path+"/verify")data={grant};
  else if(route===path+"/sign-in")status=401;
  else if(route==="/api/v1/platform/status")data={maintenanceMode:false,features:{}};
  else status=401;
  return r.fulfill({status,headers:{"access-control-allow-origin":base},contentType:"application/json",body:JSON.stringify({data})});
 });
 p.setDefaultTimeout(8500);return {c,p,calls};
};
try{
 let {c,p,calls}=await fixture(false);
 await Promise.all([p.waitForResponse(r=>r.url().endsWith("/providers")),p.goto(base+"/login")]);
 await p.getByRole("button",{name:"Login",exact:true}).waitFor();
 assert.equal(await p.getByRole("button",{name:/Continue with GitHub/}).count(),0);
 await c.close();
 ({c,p,calls}=await fixture(true));
 await p.goto(base+"/login");await p.getByRole("button",{name:"Continue with Google",exact:true}).waitFor();
 await p.getByRole("button",{name:"Continue with GitHub",exact:true}).click();
 await p.getByRole("heading",{name:"GitHub authorization fixture",exact:true}).waitFor();
 assert.equal(calls.find(x=>x.route.endsWith("/start")).body.provider,"GITHUB");
 assert.match(calls.find(x=>x.route.endsWith("/start")).body.browser,/^[A-Za-z0-9_-]{43}$/);
 await c.close();
 ({c,p,calls}=await fixture(true,"sign-in",false));
 await p.goto(base+"/auth/provider?code=fake-authorization&state="+state);
 await p.getByText("This sign-in request could not be completed.",{exact:false}).waitFor();
 assert.equal(calls.some(x=>x.route.endsWith("/verify")),false);
 assert.equal(new URL(p.url()).search,"");await c.close();
 ({c,p,calls}=await fixture(true,"sign-in"));
 await p.goto(base+"/auth/provider?code=fake-authorization&state="+state);
 await p.getByRole("heading",{name:"Verify your sign-in",exact:true}).waitFor();
 assert.equal(new URL(p.url()).search,"");
 assert.equal(calls.filter(x=>x.route.endsWith("/verify")).length,1);
 assert.equal(calls.some(x=>x.route.endsWith("/sign-in")),false);
 await p.getByLabel("Six-digit authenticator code",{exact:true}).fill("123456");
 await p.getByRole("button",{name:"Verify sign-in",exact:true}).click();
 await p.getByRole("link",{name:"Return to sign-in",exact:true}).waitFor();
 assert.deepEqual(calls.find(x=>x.route.endsWith("/sign-in")).body,{grant,browser:browserKey,otp:"123456"});
 assert.equal(await p.evaluate(()=>sessionStorage.getItem("pesaguard.linked-sign-in.pending.v1")),null);
 await c.close(); console.log("Provider UI verified: default off, authorized redirect, browser state validation, no session before MFA.");
}finally{await browser.close();}
