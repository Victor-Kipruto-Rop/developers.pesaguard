export const METHODS=["GET","POST","PUT","PATCH","DELETE","HEAD","OPTIONS"] as const;
export type Method=typeof METHODS[number];
export type Pair={id:string;key:string;value:string;description:string;enabled:boolean};
export type BodyMode="none"|"json"|"form"|"raw";
export type Auth="none"|"bearer"|"api-key";
export type DemoEnvironment="Sandbox"|"Production";
export type RequestDraft={method:Method;path:string;params:Pair[];headers:Pair[];bodyMode:BodyMode;body:string;auth:Auth;environment:DemoEnvironment;outcome:number};
export type ResponseData={status:number;latency:number;at:string;body:unknown;headers:Record<string,string>};
export type HistoryItem={id:string;request:RequestDraft;response:ResponseData};
export type SavedRequest={id:string;name:string;request:RequestDraft};
export type Collection={id:string;name:string;requests:SavedRequest[]};
export type Endpoint={path:string;method:"GET"|"POST";title:string;description:string;scope:string;category:string;body?:Record<string,unknown>};

export const MOCK_ORIGIN="https://api.example.invalid";
const pair=(id:string,key:string,value:string,description=""):Pair=>({id,key,value,description,enabled:true});
export const ROUTES:Endpoint[]=[
  {path:"/api/v1/transactions",method:"GET",title:"List Transactions",description:"Retrieve a paginated list of sample transactions for your organization.",scope:"transactions:read",category:"Transactions"},
  {path:"/api/v1/transactions/{id}",method:"GET",title:"Get a Transaction",description:"Retrieve a single sample transaction by ID.",scope:"transactions:read",category:"Transactions"},
  {path:"/api/v1/reconciliations",method:"GET",title:"List Reconciliations",description:"Inspect sample reconciliation runs.",scope:"reconciliation:read",category:"Reconciliation"},
  {path:"/api/v1/reconciliations/{id}",method:"GET",title:"Get a Reconciliation",description:"Inspect a single sample reconciliation run.",scope:"reconciliation:read",category:"Reconciliation"},
  {path:"/api/v1/expected-payments",method:"GET",title:"List Expected Payments",description:"View sample expected payment records.",scope:"expected-payments:read",category:"Expected Payments"},
  {path:"/api/v1/expected-payments",method:"POST",title:"Create an Expected Payment",description:"Simulate recording an expected payment. No money is moved.",scope:"expected-payments:write",category:"Expected Payments",body:{reference:"INV-10458",amount:5000,currency:"KES"}},
  {path:"/api/v1/fraud/alerts",method:"GET",title:"List Risk Alerts",description:"Review illustrative risk alerts, not actual fraud decisions.",scope:"fraud:read",category:"Fraud and Risk"},
  {path:"/api/v1/fraud/alerts/{id}",method:"GET",title:"Get a Risk Alert",description:"Inspect one illustrative risk alert.",scope:"fraud:read",category:"Fraud and Risk"},
  {path:"/api/v1/webhooks",method:"GET",title:"List Webhooks",description:"List illustrative webhook destinations.",scope:"webhooks:read",category:"Webhooks"},
  {path:"/api/v1/webhooks",method:"POST",title:"Create a Webhook",description:"Simulate registering a webhook. No destination is contacted.",scope:"webhooks:write",category:"Webhooks",body:{url:"https://example.invalid/webhooks",events:["item.created"]}},
];
export const DEFAULT:RequestDraft={
  method:"GET",path:ROUTES[0].path,
  params:[pair("limit","limit","20","Number of results to return (1–500)"),pair("status","status","completed","Filter by transaction status")],
  headers:[pair("accept","Accept","application/json")],bodyMode:"none",body:"",auth:"api-key",environment:"Sandbox",outcome:0,
};
export const statuses:Record<number,string>={200:"OK",201:"Created",204:"No Content",400:"Bad Request",401:"Unauthorized",403:"Forbidden",404:"Not Found",422:"Unprocessable Entity",429:"Too Many Requests",500:"Internal Server Error"};
export const transaction={transaction_id:"PG-TXN-9F4D2A8E",mpesa_receipt:"QJH7R5F2K1",reference:"INV-10458",amount:5000,currency:"KES",phone:"+2547XXXXXX78",status:"completed",received_at:"2026-12-18T20:41:16Z"};
export const firstBody={success:true,message:"Transactions retrieved successfully.",data:[transaction],meta:{limit:20,total:1267,has_more:true}};
const dataByCategory:Record<string,object>={Transactions:transaction,Reconciliation:{id:"rec_demo_001",status:"matched",matched_records:18},
  "Expected Payments":{id:"exp_demo_001",reference:"INV-10458",amount:5000,currency:"KES",status:"pending"},
  "Fraud and Risk":{id:"risk_demo_001",status:"open",reason:"Sample duplicate reference"},
  Webhooks:{id:"wh_demo_001",url:"https://example.invalid/webhooks",status:"enabled"}};

export function endpointFor(path:string,method:Method) {
  const base=path.split("?")[0];
  return ROUTES.find(route=>(route.method===method||method==="HEAD"||method==="OPTIONS")&&
    (route.path===base || route.path.endsWith("/{id}")&&base.startsWith(route.path.slice(0,-4))&&
    !!base.slice(route.path.length-4)&&!base.slice(route.path.length-4).includes("/")));
}
export function pathUrl(path:string) {
  const clean=path.trim();
  if(!/^\/api\/v1\/[^\s\\#]+$/.test(clean))return null;
  const url=new URL(clean,MOCK_ORIGIN);
  return url.origin===MOCK_ORIGIN&&url.pathname.startsWith("/api/v1/")?url:null;
}
function safePair(rows:Pair[],headers=false):Pair[] {
  return rows.slice(0,30).filter(row=>typeof row.key==="string"&&typeof row.value==="string")
    .map(row=>({...row,key:row.key.trim().slice(0,100),value:sensitive.test(row.key)?"[redacted]":row.value.slice(0,1000)}))
    .filter(row=>!headers||!row.key||/^[!#$%&'*+.\-^_`|~\w]+$/.test(row.key));
}
const sensitive=/(authorization|cookie|secret|password|passwd|token|api[-_ ]?key|credential)/i;
function redactJson(value:unknown):unknown {
  if(Array.isArray(value))return value.map(redactJson);
  if(value&&typeof value==="object")return Object.fromEntries(Object.entries(value).map(([key,value])=>[key,sensitive.test(key)?"[redacted]":redactJson(value)]));
  return value;
}
export function savedDraft(draft:RequestDraft):RequestDraft {
  const path=pathUrl(draft.path);
  if(path)for(const name of [...path.searchParams.keys()])if(sensitive.test(name))path.searchParams.set(name,"[redacted]");
  let body="";
  if(draft.bodyMode==="json"){try{body=JSON.stringify(redactJson(JSON.parse(draft.body)),null,2).slice(0,16000);}catch{}}
  if(draft.bodyMode==="form"){const rows=new URLSearchParams(draft.body);for(const name of [...rows.keys()])if(sensitive.test(name))rows.set(name,"[redacted]");body=rows.toString().slice(0,16000);}
  return {...draft,path:path?path.pathname+path.search:DEFAULT.path,params:safePair(draft.params),headers:safePair(draft.headers,true),body};
}
export const hasBody=(method:Method)=>method!=="GET"&&method!=="HEAD";
export function requestUrl(draft:RequestDraft){
  const url=pathUrl(draft.path);
  if(!url)return null;
  for(const name of [...url.searchParams.keys()])if(sensitive.test(name))url.searchParams.set(name,"[redacted]");
  for(const row of safePair(draft.params))if(row.enabled&&row.key)url.searchParams.append(row.key,row.value);
  return url;
}
export function requestHeaders(draft:RequestDraft) {
  const pairs=safePair(draft.headers,true).filter(row=>row.enabled&&row.key&&!sensitive.test(row.key));
  const all=Object.fromEntries(pairs.map(row=>[row.key,row.value]));
  if(draft.auth==="api-key")all.Authorization="Bearer <YOUR_API_KEY>";
  if(draft.auth==="bearer")all.Authorization="Bearer <YOUR_SANDBOX_TOKEN>";
  if(hasBody(draft.method)&&draft.bodyMode!=="none"&&!Object.keys(all).some(k=>k.toLowerCase()==="content-type"))
    all["Content-Type"]=draft.bodyMode==="json"?"application/json":draft.bodyMode==="form"?"application/x-www-form-urlencoded":"text/plain";
  return all;
}
function makeResponse(status:number,latency:number,body:unknown,at:string,environment:DemoEnvironment):ResponseData{
  const size=body==null?0:bytes(body);
  return {status,latency,body,at,headers:{
    "Content-Type":"application/json","Content-Length":String(size),Date:at,"Cache-Control":"no-store","X-Request-Id":"req_demo",
    "X-Simulation":"true","X-Environment":environment,"X-RateLimit-Limit":"120","X-RateLimit-Remaining":status===429?"0":"118",
    ...(status===429?{"Retry-After":"60"}:{"X-Response-Version":"1"}),
  }};
}
export const bytes=(body:unknown)=>new TextEncoder().encode(JSON.stringify(body)).length;
export const initialResponse=makeResponse(200,142,firstBody,"2026-12-18T23:17:10Z","Sandbox");
export function requestProblem(draft:RequestDraft){
  if(!requestUrl(draft))return "Use a relative path starting with /api/v1/. No external URLs are accepted.";
  if(hasBody(draft.method)&&draft.bodyMode==="json"){
    try{JSON.parse(draft.body);}catch{return "Enter valid JSON before sending a sample request.";}
  }
  return "";
}
export async function executeMock(draft:RequestDraft):Promise<ResponseData> {
  // This adapter never calls fetch, XMLHttpRequest, environment APIs, or the network.
  const start=performance.now();
  await new Promise<void>(resolve=>setTimeout(resolve,142));
  const at=new Date().toISOString(), url=requestUrl(draft), problem=requestProblem(draft), route=endpointFor(url?.pathname??"",draft.method);
  const limit=url?.searchParams.get("limit"), numeric=limit==null?20:Number(limit), auth=requestHeaders(draft);
  const fail=(status:number,message:string)=>makeResponse(status,Math.round(performance.now()-start),{success:false,message,sample:true},at,draft.environment);
  if(problem)return fail(400,problem);
  if(!route)return fail(404,"This method and path are not in the sample catalog.");
  if(!auth.Authorization&&draft.method!=="OPTIONS")return fail(401,"Select a sample authentication mode.");
  if(!Number.isInteger(numeric)||numeric<1||numeric>500)return fail(422,"limit must be an integer from 1 to 500.");
  if(draft.outcome>=400&&statuses[draft.outcome])return fail(draft.outcome,statuses[draft.outcome]+" (simulated).");
  const status=draft.method==="HEAD"||draft.method==="OPTIONS"?204:draft.outcome|| (draft.method==="POST"?201:200);
  if(status===204)return makeResponse(status,Math.round(performance.now()-start),null,at,draft.environment);
  const item=dataByCategory[route.category];
  let body:unknown;
  if(route.method==="POST"){
    if(draft.bodyMode!=="json")return fail(422,"This sample write expects a JSON body.");
    const candidate=JSON.parse(draft.body);
    if(!candidate||Array.isArray(candidate)||typeof candidate!=="object"||Object.keys(route.body??{}).some(key=>!(key in candidate)))
      return fail(422,"Use the request body example to include all required sample fields.");
    body={success:true,data:item,sample:true};
  }else if(route.path.endsWith("/{id}"))body={success:true,data:item,sample:true};
  else {
    const filter=url?.searchParams.get("status");
    const matches=!filter||("status" in item&&item.status===filter);
    body=route.category==="Transactions"?{...firstBody,data:matches?[item]:[],meta:{limit:numeric,total:matches?1267:0,has_more:matches&&1267>numeric}}:
      {success:true,data:matches?[item]:[],meta:{limit:numeric,total:matches?1:0},sample:true};
  }
  return makeResponse(status,Math.round(performance.now()-start),body,at,draft.environment);
}
const shell=(s:string)=>"'"+s.replaceAll("'","'\\''")+"'";
export function buildSnippet(lang:string,draft:RequestDraft) {
  if(!pathUrl(draft.path))return "Enter a relative sample endpoint.";
  const clean=savedDraft(draft);
  const url=requestUrl(clean)?.toString();
  if(!url)return "Enter a relative sample endpoint.";
  const headers=requestHeaders(clean),method=clean.method, hp=Object.entries(headers);
  const body=hasBody(method)&&clean.bodyMode!=="none"?clean.body:"";
  if(lang==="Python")return `import requests\n\nresponse = requests.request(\n    ${JSON.stringify(method)}, ${JSON.stringify(url)},\n    headers=${JSON.stringify(headers)},${body?`\n    data=${JSON.stringify(body)},`:""}\n)`;
  if(lang==="JavaScript")return `const response = await fetch(${JSON.stringify(url)}, {\n  method: ${JSON.stringify(method)},\n  headers: ${JSON.stringify(headers,null,2)},${body?`\n  body: ${JSON.stringify(body)},`:""}\n});`;
  if(lang==="Java")return `var request = HttpRequest.newBuilder(URI.create(${JSON.stringify(url)}))\n${hp.map(([key,value])=>`    .header(${JSON.stringify(key)}, ${JSON.stringify(value)})\n`).join("")}    .method(${JSON.stringify(method)}, ${body?`HttpRequest.BodyPublishers.ofString(${JSON.stringify(body)})`:"HttpRequest.BodyPublishers.noBody()"})\n    .build();`;
  return [`curl -X ${method} ${shell(url)}`,...hp.map(([key,value])=>`  -H ${shell(key+": "+value)}`),...(body?[`  --data ${shell(body)}`]:[])].join(" "+String.fromCharCode(92)+"\n");
}
export function loadRoute(route:Endpoint,environment:DemoEnvironment):RequestDraft{
  const txn=route===ROUTES[0];
  return {...DEFAULT,method:route.method,path:route.path.replace("{id}","sample_001"),environment,params:txn?structuredClone(DEFAULT.params):route.path.includes("{id}")||route.method==="POST"?[]:[pair("limit","limit","20","Number of results to return (1–500)")],
    bodyMode:route.body?"json":"none",body:route.body?JSON.stringify(route.body,null,2):""};
}
export function sampleCollections():Collection[] {
  return [...new Set(ROUTES.map(route=>route.category))].map((name,index)=>({name,id:`sample-${index}`,requests:ROUTES.filter(route=>route.category===name)
    .map((route,index)=>({id:`example-${index}`,name:route.title,request:loadRoute(route,"Sandbox")}))}));
}
