import assert from "node:assert/strict";
import {pathToFileURL} from "node:url";
const origin=process.env.TEST_ORIGIN||"http://127.0.0.1:4326";
assert.equal(new URL(origin).hostname,"127.0.0.1");
const {chromium}=await import(process.env.PLAYWRIGHT_MODULE?pathToFileURL(process.env.PLAYWRIGHT_MODULE).href:"playwright");
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||undefined,args:["--no-sandbox","--disable-dev-shm-usage"]});
const all=["python","nodejs","typescript","php","java","go","dotnet","csharp","github","postman","openapi","npm","composer","maven","nuget"];
try{
  for(const width of [320,768,1440]){
    const context=await browser.newContext({viewport:{width,height:1024},reducedMotion:"reduce",permissions:["clipboard-read","clipboard-write"]});
    const outside=[];
    await context.route("**/*",async route=>{
      if(new URL(route.request().url()).origin===origin)return route.continue();
      outside.push(route.request().url());await route.abort();
    });
    const page=await context.newPage();const errors=[];page.on("pageerror",error=>errors.push(error.message));
    await page.goto(origin+"/sdks/");
    await page.getByRole("heading",{name:"SDKs & libraries",exact:true}).waitFor();
    const catalog=page.getByRole("region",{name:"Client libraries",exact:true});
    await catalog.getByRole("heading",{name:"Python",exact:true}).waitFor();
    assert.equal(await catalog.getByRole("article").count(),6);
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    await page.waitForFunction(()=>Array.from(document.querySelectorAll("img.sdk-logo")).every(img=>img.complete&&img.naturalWidth>0));
    for(const brand of all){
      assert(await page.locator(`img[data-logo="${brand}"]`).count(),`Missing ${brand} at ${width}px`);
      assert.equal((await context.request.get(origin+`/sdk-logos/${brand}.svg`)).status(),200);
    }
    const sizes={card:40,tab:16,tool:24,package:16};
    for(const [placement,extent] of Object.entries(sizes)){
      const values=await page.locator(`img[data-placement="${placement}"]`).evaluateAll(images=>images.map(img=>[img.clientWidth,img.clientHeight,getComputedStyle(img).objectFit]));
      assert(values.length,`No logos with ${placement}`);
      assert(values.every(([w,h,fit])=>w===extent&&h===extent&&fit==="contain"),JSON.stringify(values));
    }
    await catalog.getByRole("button",{name:"Community libraries",exact:true}).click();
    assert.equal(await catalog.getByRole("article").count(),3);
    await catalog.getByLabel("Filter by language").selectOption("csharp");
    assert.equal(await catalog.getByRole("article").count(),1);
    await catalog.getByRole("heading",{name:".NET / C#",exact:true}).waitFor();
    await catalog.getByRole("searchbox",{name:"Search libraries"}).fill("no such sdk");
    await catalog.getByText("No libraries match those filters.").waitFor();
    await catalog.getByRole("button",{name:"Clear filters",exact:true}).click();
    await catalog.getByRole("button",{name:"Copy Python sample install command",exact:true}).click();
    assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),"pip install pesaguard");
    const toast=page.locator(".dashboard-toast");
    await toast.getByRole("button",{name:"Dismiss notification",exact:true}).click();
    const open=catalog.getByRole("button",{name:"View Python details",exact:true});
    await open.click();
    const drawer=page.getByRole("dialog",{name:"Python",exact:true});
    const icon=drawer.getByRole("img",{name:"Python logo",exact:true});
    assert.deepEqual(await icon.evaluate(img=>[img.clientWidth,img.clientHeight]),[48,48]);
    await drawer.getByRole("button",{name:"Copy terminal",exact:true}).click();
    await drawer.getByText("Sample installation command copied.",{exact:true}).waitFor();
    await drawer.getByRole("button",{name:"Dismiss notification",exact:true}).click();
    await page.keyboard.press("Escape");
    await drawer.waitFor({state:"hidden"});
    assert(await open.evaluate(el=>document.activeElement===el));
    const quick=page.getByRole("region",{name:"Quick start"});
    await quick.getByRole("tab",{name:"TypeScript",exact:true}).click();
    await quick.getByText("quickstart.ts",{exact:true}).waitFor();
    await quick.getByRole("button",{name:"Copy quickstart.ts",exact:true}).click();
    assert.match(await page.evaluate(()=>navigator.clipboard.readText()),/type ApiResponse/);
    await toast.getByRole("button",{name:"Dismiss notification",exact:true}).click();
    const tools=page.getByRole("region",{name:"Developer tools",exact:true});
    const api=tools.getByRole("region",{name:"API tools",exact:true});
    const guides=tools.getByRole("region",{name:"Guides & examples",exact:true});
    assert.equal(await api.getByRole("listitem").count(),3);
    assert.equal(await guides.getByRole("listitem").count(),3);
    assert.equal(await guides.getByRole("link",{name:"View webhook examples",exact:true}).getAttribute("href"),"/webhooks/");
    for(const [action,title,file] of [
      ["View specification","OpenAPI specification","openapi.preview.json"],
      ["View collection","Postman collection","postman.preview.json"],
    ]){
      const button=api.getByRole("button",{name:action,exact:true});
      await button.click();
      const modal=page.getByRole("dialog",{name:title,exact:true});
      await modal.getByText(file,{exact:true}).waitFor();
      const download=page.waitForEvent("download");
      await modal.getByRole("button",{name:"Download sample JSON"}).click();
      assert.equal((await download).suggestedFilename(),file);
      await modal.getByRole("button",{name:"Dismiss notification"}).click();
      await page.keyboard.press("Escape");
      await modal.waitFor({state:"hidden"});
      assert(await button.evaluate(el=>document.activeElement===el));
    }
    if(width<1024){await page.getByRole("button",{name:"More actions",exact:true}).click();await page.getByRole("menuitem",{name:"Go live",exact:true}).click();}
    else await page.getByRole("button",{name:"Go live",exact:true}).click();
    await page.getByRole("button",{name:"View Live mode",exact:true}).click();
    await page.getByText("Live mode examples",{exact:false}).waitFor();
    assert.deepEqual(errors,[]);
    assert.deepEqual(outside,[]);
    await context.close();
    console.log(`PASS ${width}px: all 15 local logos, dimensions, filters, drawer focus, copies and Live sample mode.`);
  }
} finally {await browser.close();}
