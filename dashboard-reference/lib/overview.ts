import type {Environment} from "./navigation";

export const LAST_SAMPLE_DAY="2026-12-18";
const DAY=86_400_000;
export type DateRange={start:string;end:string};
export type Day={date:string; requests:number;client:number;server:number;latency:number;delivered:number;webhookAttempts:number};
export type Request={id:string;method:"GET"|"POST";path:string;status:number;ms:number;time:string};
export type Delivery={id:string;event:string;destination:string;status:"Delivered"|"Pending"|"Failed";attempts:number;time:string};
export type Step={id:string;title:string;description:string;href:string;action:string};
export type Service={name:string;status:"Operational"|"Degraded performance"|"Partial outage"|"Major outage"|"Unknown"};
export type Overview={days:Day[];current:Totals;previous:Totals;requests:Request[];deliveries:Delivery[];
  usage:{used:number;limit:number;start:string;end:string;reset:string};services:Service[];refreshedAt:string};
type Totals={requests:number;success:number;client:number;server:number;average:number|null;delivered:number;webhookAttempts:number};

export const steps:Step[]=[
  {id:"workspace",title:"Create your developer workspace",description:"Your sample workspace is ready.",href:"/settings/",action:"Workspace settings"},
  {id:"key",title:"Generate a test API key",description:"Use a sample key to explore credential management.",href:"/api-keys/",action:"API keys"},
  {id:"request",title:"Make your first API request",description:"Run an example in the local Playground.",href:"/playground/",action:"API playground"},
  {id:"webhook",title:"Configure a webhook endpoint",description:"Add a Sandbox destination and select simulation events.",href:"/webhooks/",action:"Webhooks"},
];
const services:Service[]=[{name:"Core API",status:"Unknown"},{name:"Webhook delivery",status:"Unknown"},{name:"Reconciliation service",status:"Unknown"},{name:"Authentication",status:"Unknown"}];

function offset(date:string,days:number){return new Date(Date.parse(date+"T00:00:00Z")+days*DAY).toISOString().slice(0,10);}
function isDay(value:string){
  if(!/^\d{4}-\d{2}-\d{2}$/.test(value))return false;
  const date=new Date(value+"T00:00:00Z");
  return !Number.isNaN(date.valueOf())&&date.toISOString().slice(0,10)===value;
}
export function preset(days:number):DateRange {return {start:offset(LAST_SAMPLE_DAY,1-days),end:LAST_SAMPLE_DAY};}
export function checkRange(range:DateRange){
  if(!isDay(range.start)||!isDay(range.end))return "Choose both a start and an end date.";
  if(range.start>range.end)return "The end date must be on or after the start date.";
  if((Date.parse(range.end)-Date.parse(range.start))/DAY>=90)return "Choose a range of up to 90 days.";
  return "";
}
const testWeek=[3124,3521,3409,3640,3558,3682,3922];
const priorWeek=[3012,3001,3122,3210,3221,3300,3248];
const testDaily:Day[]=Array.from({length:60},(_,index)=>{
  const date=offset(LAST_SAMPLE_DAY,index-59);
  if(index>=53){
    const at=index-53;
    return {date,requests:testWeek[at],client:[4,5,4,6,5,6,8][at],server:[1,1,0,2,1,1,1][at],latency:[144,149,138,150,133,141,141][at],
      delivered:[161,174,168,186,178,201,216][at],webhookAttempts:[162,175,168,188,179,202,216][at]};
  }
  if(index>=46)return {date,requests:priorWeek[index-46],client:6,server:1,latency:160,delivered:110+index%23,webhookAttempts:112+index%23};
  return {date,requests:2080+(index*137)%980,client:4+index%6,server:index%3,latency:129+(index*19)%51,
    delivered:85+index%47,webhookAttempts:86+index%47};
});
const liveDaily:Day[]=Array.from({length:60},(_,index)=>({
  date:offset(LAST_SAMPLE_DAY,index-59),requests:720+(index*239)%1480,
  client:2+(index*3)%9,server:index%4,latency:103+(index*11)%45,delivered:35+(index*5)%67,
  webhookAttempts:36+(index*5)%67,
}));
const testRequests:Request[]=[
  {id:"req_demo_211",method:"GET",path:"/api/v1/transactions",status:200,ms:124,time:"2026-12-18T20:50:00Z"},
  {id:"req_demo_210",method:"POST",path:"/api/v1/expected-payments",status:201,ms:186,time:"2026-12-18T20:48:00Z"},
  {id:"req_demo_209",method:"GET",path:"/api/v1/reconciliation",status:200,ms:98,time:"2026-12-18T20:45:00Z"},
  {id:"req_demo_208",method:"GET",path:"/api/v1/transactions/txn_1024",status:404,ms:72,time:"2026-12-18T20:42:00Z"},
  {id:"req_demo_207",method:"POST",path:"/api/v1/webhooks",status:201,ms:156,time:"2026-12-18T20:38:00Z"},
];
const liveRequests:Request[]=[
  {id:"req_live_demo_62",method:"GET",path:"/api/v1/reconciliations",status:200,ms:108,time:"2026-12-18T19:10:00Z"},
  {id:"req_live_demo_61",method:"GET",path:"/api/v1/transactions",status:429,ms:62,time:"2026-12-18T19:04:00Z"},
  {id:"req_live_demo_60",method:"GET",path:"/api/v1/transactions/example",status:200,ms:117,time:"2026-12-18T18:52:00Z"},
];
const testDeliveries:Delivery[]=[
  {id:"delivery_demo_100",event:"item.created",destination:"Sample workspace endpoint",status:"Delivered",attempts:1,time:"2026-12-18T20:47:00Z"},
  {id:"delivery_demo_099",event:"item.updated",destination:"Sample workspace endpoint",status:"Delivered",attempts:1,time:"2026-12-18T20:43:00Z"},
  {id:"delivery_demo_098",event:"item.deleted",destination:"Sample archive",status:"Pending",attempts:0,time:"2026-12-18T20:38:00Z"},
  {id:"delivery_demo_097",event:"delivery.failed",destination:"Sample retry monitor",status:"Failed",attempts:3,time:"2026-12-18T20:36:00Z"},
  {id:"delivery_demo_096",event:"item.created",destination:"Sample archive",status:"Delivered",attempts:2,time:"2026-12-18T20:34:00Z"},
];
const liveDeliveries:Delivery[]=[
  {id:"delivery_live_demo_50",event:"item.updated",destination:"Live demo receiver",status:"Delivered",attempts:1,time:"2026-12-18T19:01:00Z"},
  {id:"delivery_live_demo_49",event:"item.created",destination:"Live demo receiver",status:"Pending",attempts:0,time:"2026-12-18T18:40:00Z"},
];
function summarize(days:Day[]):Totals{
  const result=days.reduce((acc,row)=>({requests:acc.requests+row.requests,client:acc.client+row.client,server:acc.server+row.server,
    latency:acc.latency+row.requests*row.latency,delivered:acc.delivered+row.delivered,webhookAttempts:acc.webhookAttempts+row.webhookAttempts}),
      {requests:0,client:0,server:0,latency:0,delivered:0,webhookAttempts:0});
  return {requests:result.requests,client:result.client,server:result.server,success:result.requests-result.client-result.server,
    average:result.requests?result.latency/result.requests:null,delivered:result.delivered,webhookAttempts:result.webhookAttempts};
}
const contains=(range:DateRange,date:string)=>date>=range.start&&date<=range.end;
export async function getOverview(workspace:string,env:Environment,range:DateRange):Promise<Overview>{
  // The preview has one sample workspace. The caller keys caching by workspace,
  // environment and both dates; this adapter never requests production data.
  if(!workspace.trim())throw Error("Select a workspace to see this overview.");
  const error=checkRange(range);
  if(error)throw Error(error);
  await new Promise<void>(resolve=>setTimeout(resolve,130));
  const source=env==="test"?testDaily:liveDaily;
  const previousEnd=offset(range.start,-1);
  const interval=(Date.parse(range.end)-Date.parse(range.start))/DAY;
  const previousRange={start:offset(previousEnd,-interval),end:previousEnd};
  const days=source.filter(row=>contains(range,row.date));
  return {days,current:summarize(days),previous:summarize(source.filter(row=>contains(previousRange,row.date))),
    requests:(env==="test"?testRequests:liveRequests).filter(row=>contains(range,row.time.slice(0,10))),
    deliveries:(env==="test"?testDeliveries:liveDeliveries).filter(row=>contains(range,row.time.slice(0,10))),
    usage:{used:summarize(source.filter(row=>row.date>="2026-12-12")).requests,limit:env==="test"?100_000:50_000,start:"2026-12-12",end:LAST_SAMPLE_DAY,reset:"2026-12-19"},
    services,refreshedAt:new Date().toISOString()};
}
