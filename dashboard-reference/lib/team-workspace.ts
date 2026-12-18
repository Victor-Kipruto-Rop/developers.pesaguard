import type { Environment } from "./navigation";

export const DAY=86400000;
export const invitationPolicy={validity:7*DAY,resendCooldown:60000,sendLimit:12,sendWindow:3600000,batchLimit:8} as const;
export const roles=["Owner","Administrator","Developer","Analyst","Viewer"] as const;
export type Role=typeof roles[number];
export type InviteRole=Exclude<Role,"Owner">;
export const roleDescription:Record<Role,string>={
 Owner:"Full workspace administration. Ownership transfer requires a verified backend and fresh step-up authentication.",
 Administrator:"Manages collaborators and integration resources within their assigned authority. Cannot modify owners or administrators.",
 Developer:"Builds integrations, manages supported resources and inspects scoped activity.",
 Analyst:"Inspects monitoring data. Issue management and exports require an explicit scope.",
 Viewer:"Reads permitted developer resources and monitoring data without modifying them.",
};
export const backendRoles:Record<Role,string>={Owner:"OWNER",Administrator:"ADMIN",Developer:"DEVELOPER",Analyst:"ANALYST",Viewer:"VIEWER"};
const all="yyyyy",builders="yyynn",admins="yynnn";
export const permissionGroups=[
 ["Workspace",[
  ["ORGANIZATION_READ","View overview",all],["WORKSPACE_SETTINGS_UPDATE","Manage workspace settings","yrnnn"],
  ["PROJECT_UPDATE","Manage projects",builders],["SECURITY_CONTROL","Manage workspace security","ynnnn"],
  ["preview:ownership-transfer","Transfer ownership","ynnnn"],
 ]],
 ["Team management",[
  ["preview:members-read","View members",admins],["WORKSPACE_INVITE","Invite members",admins],["preview:invitations-manage","Manage invitations",admins],
  ["preview:member-role","Change member roles",admins],["preview:member-suspend","Suspend members",admins],
  ["WORKSPACE_MEMBER_REMOVE","Remove members",admins],
 ]],
 ["API credentials",[
  ["CREDENTIAL_READ","View API key metadata",builders],["CREDENTIAL_CREATE","Create API keys",builders],["CREDENTIAL_ROTATE","Rotate API keys",builders],
  ["CREDENTIAL_REVOKE","Revoke API keys","yyrnn"],
 ]],
 ["Webhooks",[
  ["WEBHOOK_READ","View endpoints",builders],["WEBHOOK_CREATE","Create endpoints",builders],["WEBHOOK_UPDATE","Update endpoints",builders],
  ["WEBHOOK_DELETE","Delete endpoints",builders],["preview:webhook-rotate","Rotate signing secrets",builders],
  ["preview:event-replay","Replay events / retry deliveries","yyrnn"],
 ]],
 ["Developer tools",[
  ["preview:playground","Use API playground",builders],["SANDBOX_EXECUTE","Execute authorized test requests",builders],
  ["preview:live-execute","Execute authorized live requests","yyrnn"],["preview:sdk-read","View SDKs and libraries",all],
 ]],
 ["Monitoring",[
  ["preview:logs-read","View request logs",all],["preview:events-read","View events",all],["USAGE_READ","View usage",all],["preview:errors-read","View errors",all],
  ["preview:errors-manage","Manage error issues","yyyrn"],["preview:monitoring-export","Export monitoring data","yyyrn"],
  ["preview:usage-alerts","Manage usage alerts","yyrnn"],
 ]],
 ["Security",[
  ["AUDIT_READ","View authorized audit activity","yyyyn"],["ENVIRONMENT_UPDATE","Manage environment access",admins],
 ]],
] as const;
export type PermissionId=typeof permissionGroups[number][1][number][0];
export const permissions=permissionGroups.flatMap(([group,rows])=>rows.map(([id,label,flags])=>({group,id,label,flags})));
export const levelFor=(role:Role,id:PermissionId)=>permissions.find(p=>p.id===id)?.flags[roles.indexOf(role)] as "y"|"r"|"n"|undefined;
export const permissionText=(id:PermissionId)=>permissions.find(p=>p.id===id)?.label??id;
export type Project={id:string;name:string};
export type Access={projects:"all"|string[];environments:Environment[];overrides:PermissionId[]};
export type MembershipStatus="Active"|"Suspended"|"Removed";
export type InvitationStatus="Pending"|"Accepted"|"Expired"|"Revoked";
export type Person={id:string;userId:string;workspaceId:string;name:string;email:string;avatarUrl?:string;role:Role;status:MembershipStatus;
 access:Access;invitedBy:string;joined:number;lastActive:number|null;mfa:"Verified"|"Not enrolled"|"Unknown";revision:number;accessEpoch:number};
export type Invite={id:string;workspaceId:string;email:string;role:InviteRole;access:Access;invitedBy:string;status:InvitationStatus;
 created:number;sent:number;expires:number;accepted:number|null;revoked:number|null;message:string;revision:number};
export type Audit={id:string;workspaceId:string;actorId:string;actor:string;targetId:string;target:string;action:string;previous:string|null;next:string|null;detail?:string;at:number};
export type Snapshot={workspaceId:string;actor:Person;projects:Project[];members:Person[];invitations:Invite[];audit:Audit[];now:number};
export type TeamScope={workspaceId:string;workspaceName:string;defaultProject:Project;actorId:string;manage:boolean};
export type ChangeMember={mode:"suspend"|"restore"|"remove"|"revoke";id:string;revision:number;reason?:string};
export type InviteDraft={emails:string;role:InviteRole;access:Access;message:string};
export type Acceptance={authenticated:boolean;emailVerified:boolean;email:string;name:string;decision:"accept"|"decline"};
export type AccountAction="delete"|"suspend";
export const ACCOUNT_DELETION_DELAY=30*DAY;
export type AccountRequest={id:string;memberId:string;memberName:string;kind:AccountAction;createdAt:number;
 reviewers:{id:string;name:string;approvedAt:number|null}[]; status:"Pending"|"Declined"|"Cancelled"|"Scheduled"|"Suspended";
 scheduledAt:number|null;revision:number};
type Store={personalSuspensions:Set<string>;requests:AccountRequest[];members:Person[];invitations:Invite[];audit:Audit[];projects:Project[];sends:{actor:string;at:number}[]};
const stores=new Map<string,Store>();
const ownerId="mem_owner";
const full=():Access=>({projects:"all",environments:["test","live"],overrides:[]});
export const newAccess=():Access=>({projects:"all",environments:["test"],overrides:[]});
export const envLabel=(access:Access)=>access.environments.includes("test")&&access.environments.includes("live")?"Test & Live":
  access.environments.includes("live")?"Live only":access.environments.includes("test")?"Test only":"No access";
const readable=(value:string,max:number)=>value.trim().slice(0,max);
const id=()=>crypto.randomUUID();
function projectIds(access:Access,projects:Project[]){return access.projects==="all"?projects.map(p=>p.id):access.projects;}
export function effectivePermissions(role:Role,access:Access,status:MembershipStatus="Active",project?:string,env?:Environment):PermissionId[]{
 if(status!=="Active"||!access.environments.length||access.projects!=="all"&&!access.projects.length)return [];
 if(project&&access.projects!=="all"&&!access.projects.includes(project))return [];
 if(env&&!access.environments.includes(env))return [];
 return permissions.filter(p=>(levelFor(role,p.id)==="y"||levelFor(role,p.id)==="r"&&access.overrides.includes(p.id))&&
   (p.id!=="preview:live-execute"||(env!=="test"&&access.environments.includes("live")))&&
   (p.id!=="SANDBOX_EXECUTE"||(env!=="live"&&access.environments.includes("test")))).map(p=>p.id);
}
const modelNote=(s:string)=>{
 const clean=s.trim();
 if(clean.length>500)throw Error("Use 500 characters or fewer.");
 if(/(?:password|authorization|secret|token|otp)\s*[:=]|\b(?:sk|pk|whsec)[_-][\w-]+|\beyJ[\w.-]+/i.test(clean))throw Error("Do not enter credentials or verification codes.");
 return clean;
};
const canonical=(s:string)=>{
 const e=s.trim().toLowerCase();
 if(e.length>254||!(/^[a-z0-9.!#$%&'*+/=?^_`{|}~-]{1,64}@[a-z0-9](?:[a-z0-9-]*[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]*[a-z0-9])?)+$/i.test(e))||e.split("@")[0].split(".").some(x=>!x))
  throw Error("Enter valid email addresses separated by a comma or new line.");
 return e;
};
export function inviteEmails(input:string){
 if(input.length>2048)throw Error("The email list is too long.");
 const result=input.split(/[,;\n]/).filter(x=>x.trim()).map(canonical);
 if(!result.length||result.length>invitationPolicy.batchLimit)throw Error("Enter one to eight email addresses.");
 if(new Set(result).size!==result.length)throw Error("Remove duplicate email addresses.");
 return result;
}
export function invitationStatus(i:Invite,now=Date.now()):InvitationStatus {
 return i.status==="Pending"&&i.expires<=now?"Expired":i.status;
}
function seed(scope:TeamScope):Store{
 const now=Date.now(),wid=scope.workspaceId,p=scope.defaultProject;
 const projects=[p,{id:"prj_payments",name:"Payments integration"},{id:"prj_delivery",name:"Webhook operations"}].filter((x,i,a)=>a.findIndex(v=>v.id===x.id)===i);
 const known:[string,string,Role,MembershipStatus,Access,Person["mfa"]][]=[
  ["owner","Victor Kipruto","Owner","Active",full(),"Verified"],
  ["james","James Mwangi","Administrator","Active",full(),"Verified"],
  ["sarah","Sarah Wanjiku","Developer","Active",{...full(),projects:[p.id,"prj_payments"]},"Verified"],
  ["brian","Brian Otieno","Developer","Active",{...newAccess(),projects:[p.id]},"Not enrolled"],
  ["grace","Grace Achieng","Analyst","Active",full(),"Unknown"],
  ["daniel","Daniel Kimani","Viewer","Suspended",{...newAccess(),projects:["prj_delivery"]},"Unknown"],
 ];
 const members=known.map(([mid,name,role,status,access,mfa],i):Person=>({id:"mem_"+mid,userId:"usr_demo_"+mid,workspaceId:wid,
  name,email:mid+"@example.invalid",role,status,access,mfa,invitedBy:i?ownerId:"",joined:now-(60-i*6)*DAY,lastActive:i===5?now-10*DAY:now-i*3*3600000,revision:1,accessEpoch:0}));
 const iv=(iid:string,email:string,role:InviteRole,status:InvitationStatus,days:number,access:Access):Invite=>{
  const created=now-days*DAY;return {id:iid,workspaceId:wid,email,role,status,access,invitedBy:ownerId,created,sent:created,expires:created+invitationPolicy.validity,
   accepted:status==="Accepted"?created+DAY:null,revoked:status==="Revoked"?created+DAY:null,message:"",revision:1};
 };
 const invitations=[iv("inv_developer","developer@example.invalid","Developer","Pending",1,newAccess()),
  iv("inv_analyst","analyst@example.invalid","Analyst","Pending",2,full()),
  iv("inv_reviewer","reviewer@example.invalid","Viewer","Expired",10,newAccess()),
  iv("inv_accepted","sarah@example.invalid","Developer","Accepted",42,full()),
  iv("inv_revoked","former@example.invalid","Viewer","Revoked",9,newAccess())];
 const audit:Audit[]=[
  ...members.map(m=>({id:"log_"+m.id,workspaceId:wid,actorId:ownerId,actor:"Victor Kipruto",targetId:m.id,target:m.name,
   action:"Member joined",previous:null,next:m.role,at:m.joined})),
  ...invitations.map(i=>({id:"log_"+i.id,workspaceId:wid,actorId:ownerId,actor:"Victor Kipruto",targetId:i.id,target:i.email,
   action:i.status==="Revoked"?"Invitation revoked":i.status==="Accepted"?"Invitation accepted":"Member invited",previous:null,next:i.role,at:i.accepted??i.revoked??i.created})),
  {id:"log_suspended",workspaceId:wid,actorId:ownerId,actor:"Victor Kipruto",targetId:"mem_daniel",target:"Daniel Kimani",action:"Access suspended",previous:"Active",next:"Suspended",at:now-9*DAY},
  {id:"log_sarah_access",workspaceId:wid,actorId:"mem_james",actor:"James Mwangi",targetId:"mem_sarah",target:"Sarah Wanjiku",action:"Live access granted",previous:"Test only",next:"Test & Live",at:now-5*DAY},
 ];
 return {personalSuspensions:new Set(),requests:[],members,invitations,audit,projects,sends:[]};
}
function state(scope:TeamScope){
 if(!scope.workspaceId||!scope.defaultProject.id)throw Error("Workspace scope is unavailable.");
 const saved=stores.get(scope.workspaceId);if(saved)return saved;
 if(stores.size>=12)stores.delete(stores.keys().next().value!);
 const next=seed(scope);stores.set(scope.workspaceId,next);return next;
}
function actorFor(scope:TeamScope,s:Store){
 const person=s.members.find(m=>m.id===scope.actorId&&m.workspaceId===scope.workspaceId&&m.status==="Active"&&!s.personalSuspensions.has(m.id));
 if(!person)throw Error("You don’t have access to this sample workspace.");
 return person;
}
const denied=()=>new Error("You don’t have permission to perform this action.");
function requireManage(scope:TeamScope,s:Store){
 const actor=actorFor(scope,s);
 if(!scope.manage||!(actor.role==="Owner"||actor.role==="Administrator"))throw denied();
 return actor;
}
function targetMember(scope:TeamScope,s:Store,actor:Person,mid:string,revision:number){
 const row=s.members.find(m=>m.id===mid&&m.status!=="Removed"&&m.workspaceId===scope.workspaceId);
 if(!row)throw Error("This member is no longer available.");
 if(row.revision!==revision)throw Error("This member changed. Refresh and try again.");
 if(row.id===actor.id||row.role==="Owner"||actor.role!=="Owner"&&row.role==="Administrator")throw denied();
 return row;
}
function targetInvite(scope:TeamScope,s:Store,actor:Person,iid:string,revision:number){
 const row=s.invitations.find(i=>i.id===iid&&i.workspaceId===scope.workspaceId);
 if(!row)throw Error("This invitation is no longer available.");
 if(row.revision!==revision)throw Error("This invitation changed. Refresh and try again.");
 if(actor.role!=="Owner"&&row.role==="Administrator")throw denied();
 return row;
}
export const assignable=(scope:TeamScope,actor:Person):InviteRole[]=>!scope.manage||actor.status!=="Active"?[]:
 actor.role==="Owner"?["Administrator","Developer","Analyst","Viewer"]:actor.role==="Administrator"?["Developer","Analyst","Viewer"]:[];
export function canManageMember(scope:TeamScope,actor:Person,target:Person){
 return scope.manage&&actor.status==="Active"&&target.status!=="Removed"&&actor.workspaceId===scope.workspaceId&&target.workspaceId===scope.workspaceId&&
  actor.id!==target.id&&target.role!=="Owner"&&(actor.role==="Owner"||actor.role==="Administrator"&&target.role!=="Administrator");
}
export const hasElevatedAccess=(m:Person)=>m.role!=="Viewer"||m.access.environments.includes("live")||m.access.overrides.length>0;
export const canManageInvite=(scope:TeamScope,actor:Person,invite:Invite)=>scope.manage&&actor.status==="Active"&&actor.workspaceId===scope.workspaceId&&invite.workspaceId===scope.workspaceId&&
  (actor.role==="Owner"||actor.role==="Administrator"&&invite.role!=="Administrator");
function allowedAccess(scope:TeamScope,s:Store,actor:Person,role:InviteRole,access:Access):Access{
 if(!assignable(scope,actor).includes(role))throw denied();
 const projects=access.projects==="all"?"all":[...new Set(access.projects)].sort();
 const env=[...new Set(access.environments)];
 const overrides=[...new Set(access.overrides)].sort();
 if(!env.length||env.some(e=>!["test","live"].includes(e)||!actor.access.environments.includes(e)))throw Error("Select only environments you are authorized to grant.");
 if(projects==="all"&&actor.access.projects!=="all")throw denied();
 if(projects!=="all"&&(!projects.length||projects.some(p=>!s.projects.some(x=>x.id===p)||!projectIds(actor.access,s.projects).includes(p))))
  throw Error("Select at least one authorized project.");
 const next={projects,environments:env,overrides} as Access;
 const yours=effectivePermissions(actor.role,actor.access);
 if(overrides.some(p=>levelFor(role,p)!=="r"||!yours.includes(p)))throw denied();
 if(effectivePermissions(role,next).some(p=>!yours.includes(p)))throw denied();
 return next;
}
function audit(s:Store,scope:TeamScope,actor:{id:string;name:string},target:{id:string;name:string},action:string,previous?:string,next?:string,detail?:string,at=Date.now()){
 s.audit.push({id:id(),workspaceId:scope.workspaceId,actorId:actor.id,actor:actor.name,targetId:target.id,target:target.name,action,
  previous:previous??null,next:next??null,detail,at});
}
const accessText=(a:Access)=>envLabel(a)+" · "+(a.projects==="all"?"All projects":a.projects.join(", "))+(a.overrides.length?" · Explicit: "+a.overrides.map(permissionText).join(", "):"");
function charge(s:Store,actor:Person,count:number,now:number){
 const recent=s.sends.filter(r=>now-r.at<invitationPolicy.sendWindow);
 if(recent.filter(r=>r.actor===actor.id).length+count>invitationPolicy.sendLimit)throw Error("Sample invitation rate limit reached. Try again in an hour.");
 s.sends=[...recent,...Array.from({length:count},()=>({actor:actor.id,at:now}))];
}
function duplicate(s:Store,email:string,now:number,except?:string){
 if(s.members.some(m=>m.status!=="Removed"&&m.email===email))throw Error(email+" already has a workspace membership.");
 if(s.invitations.some(i=>i.id!==except&&i.email===email&&invitationStatus(i,now)==="Pending"))throw Error(email+" already has a pending invitation.");
}
function wait(signal?:AbortSignal){
 return new Promise<void>((resolve,reject)=>{
  const abort=()=>{clearTimeout(timer);reject(new DOMException("Cancelled","AbortError"));};
  const timer=setTimeout(()=>{signal?.removeEventListener("abort",abort);resolve();},100);
  if(signal?.aborted)abort();else signal?.addEventListener("abort",abort,{once:true});
 });
}
const isVerified=(s:Store,m:Person)=>m.status==="Active"&&m.mfa==="Verified"&&!s.personalSuspensions.has(m.id);
const reviewersFor=(s:Store,member:Person)=>s.members.filter(m=>m.id!==member.id&&isVerified(s,m));
function checkAccountAction(s:Store,member:Person){
 if(!isVerified(s,member))throw Error("An active account with verified MFA is required.");
 if(member.role==="Owner"&&!s.members.some(m=>m.id!==member.id&&m.role==="Owner"&&isVerified(s,m)))
  throw Error("Transfer ownership to another active, MFA-verified owner first.");
}
export const accountSource={
 async read(scope:TeamScope){
  const s=state(scope);
  const member=s.members.find(m=>m.id===scope.actorId&&m.status!=="Removed");
  if(!member)throw denied();
  let blocker:string|null=null;
  try{checkAccountAction(s,member);}catch(e){blocker=(e as Error).message;}
  return structuredClone({member,personalSuspended:s.personalSuspensions.has(member.id),blocker,reviewers:reviewersFor(s,member).map(m=>({id:m.id,name:m.name})),
   requests:s.requests.filter(r=>r.memberId===member.id||isVerified(s,member)&&r.reviewers.some(v=>v.id===member.id)),
   personas:s.members.filter(m=>m.id.startsWith("mem_")&&m.status!=="Removed").map(m=>({id:m.id,name:m.name,role:m.role}))});
 },
 async request(scope:TeamScope,kind:AccountAction,selection:"all"|string[],confirmed:boolean){
  if(!confirmed||!["delete","suspend"].includes(kind))throw denied();
  const s=state(scope),member=actorFor(scope,s);
  checkAccountAction(s,member);
  if(s.requests.some(r=>r.memberId===member.id&&["Pending","Scheduled"].includes(r.status)))throw Error("Cancel the existing request before starting another.");
  const eligible=reviewersFor(s,member);
  const ids=selection==="all"?eligible.map(m=>m.id):[...new Set(selection)];
  if(!ids.length||ids.some(id=>!eligible.some(m=>m.id===id)))throw Error("Choose at least one eligible reviewer.");
  const row:AccountRequest={id:id(),memberId:member.id,memberName:member.name,kind,createdAt:Date.now(),reviewers:ids.map(id=>({id,
   name:eligible.find(m=>m.id===id)!.name,approvedAt:null})),status:"Pending",scheduledAt:null,revision:1};
  s.requests.push(row);audit(s,scope,member,member,`Account ${kind==="delete"?"deletion":"suspension"} requested`,undefined,"Pending");
 },
 async decide(scope:TeamScope,id:string,revision:number,decision:"approve"|"decline"|"cancel"){
  const s=state(scope),actor=actorFor(scope,s),row=s.requests.find(r=>r.id===id);
  if(!row||row.revision!==revision)throw Error("This request changed or is unavailable. Refresh and try again.");
  const target=s.members.find(m=>m.id===row.memberId);
  if(!target)throw denied();
  if(decision==="cancel"){
   if(actor.id!==target.id||!["Pending","Scheduled"].includes(row.status))throw denied();
   if(row.scheduledAt!==null&&Date.now()>=row.scheduledAt)throw Error("The 30-day cancellation period has ended.");
   const previous=row.status;row.status="Cancelled";row.revision++;
   audit(s,scope,actor,target,"Account request cancelled",previous,row.status);return row.status;
  }
  const vote=row.reviewers.find(m=>m.id===actor.id);
  if(!isVerified(s,actor)||actor.id===target.id||!vote||vote.approvedAt!==null||row.status!=="Pending"||
    (decision!=="approve"&&decision!=="decline"))throw denied();
  if(decision==="decline"){
   row.status="Declined";row.revision++;audit(s,scope,actor,target,"Account request declined","Pending","Declined");return row.status;
  }
  checkAccountAction(s,target);
  if(row.reviewers.some(v=>!s.members.some(m=>m.id===v.id&&isVerified(s,m))))
   throw Error("A reviewer is no longer eligible. Ask the requester to cancel and select reviewers again.");
  const now=Date.now();
  vote.approvedAt=now;row.revision++;
  audit(s,scope,actor,target,"Account request approved",undefined,undefined,undefined,now);
  if(row.reviewers.every(v=>v.approvedAt!==null)){
   if(row.kind==="delete"){
    row.status="Scheduled";row.scheduledAt=now+ACCOUNT_DELETION_DELAY;
    audit(s,scope,actor,target,"Account deletion scheduled","Pending","Scheduled",undefined,now);
   }else{
    s.personalSuspensions.add(target.id);target.revision++;target.accessEpoch++;
    row.status="Suspended";audit(s,scope,actor,target,"Personal account suspended","Pending","Suspended",undefined,now);
   }
  }
  return row.status;
 }
};

// Only an in-memory preview adapter. No requests, auth bypasses, invitation tokens,
// email delivery, credential revocation, or production membership operations.
export const teamSource = {
 async read(scope:TeamScope,signal?:AbortSignal):Promise<Snapshot>{
  await wait(signal);const s=state(scope),actor=actorFor(scope,s),now=Date.now();
  if(!effectivePermissions(actor.role,actor.access).includes("preview:members-read"))throw denied();
  const manage=assignable(scope,actor).length>0;
  return structuredClone({workspaceId:scope.workspaceId,actor,projects:s.projects,members:s.members.filter(m=>m.status!=="Removed").map(m=>({...m,mfa:manage?m.mfa:"Unknown" as const})),
    invitations:manage?s.invitations.map(i=>({...i,status:invitationStatus(i,now)})):[],
    audit:manage?[...s.audit].sort((a,b)=>b.at-a.at):[],now});
 },
 async invite(scope:TeamScope,draft:InviteDraft,signal?:AbortSignal){
  await wait(signal);const s=state(scope),actor=requireManage(scope,s),now=Date.now();
  const emails=inviteEmails(draft.emails),access=allowedAccess(scope,s,actor,draft.role,draft.access),message=modelNote(draft.message);
  emails.forEach(e=>duplicate(s,e,now));charge(s,actor,emails.length,now);
  const created=emails.map((email):Invite=>({id:id(),workspaceId:scope.workspaceId,email,role:draft.role,access:structuredClone(access),invitedBy:actor.id,status:"Pending",
   created:now,sent:now,expires:now+invitationPolicy.validity,accepted:null,revoked:null,message,revision:1}));
  for(const row of created){s.invitations.push(row);audit(s,scope,actor,{id:row.id,name:row.email},"Member invited",undefined,row.role,accessText(access),now);}
  return created.length;
 },
 async changeAccess(scope:TeamScope,mid:string,revision:number,role:InviteRole,access:Access,confirmed:boolean,signal?:AbortSignal){
  if(!confirmed)throw Error("Confirm the access change before applying it.");
  await wait(signal);const s=state(scope),actor=requireManage(scope,s),row=targetMember(scope,s,actor,mid,revision);
  const next=allowedAccess(scope,s,actor,role,access),previous=accessText(row.access);
  if(row.role!==role)audit(s,scope,actor,row,"Role updated",row.role,role);
  if(previous!==accessText(next))audit(s,scope,actor,row,"Permissions updated",previous,accessText(next));
  if(!row.access.environments.includes("live")&&next.environments.includes("live"))audit(s,scope,actor,row,"Live access granted",envLabel(row.access),envLabel(next));
  row.role=role;row.access=next;row.revision++;row.accessEpoch++;
 },
 async membership(scope:TeamScope,input:ChangeMember,confirmed:boolean,signal?:AbortSignal){
  if(!confirmed)throw Error("Confirm the membership change before applying it.");
  await wait(signal);const s=state(scope),actor=requireManage(scope,s),row=targetMember(scope,s,actor,input.id,input.revision);
  const prior=row.status, detail=modelNote(input.reason??"");
  if(input.mode==="revoke"){
   if(!hasElevatedAccess(row))throw Error("This member already has restricted access.");
   const previous=`${row.role} · ${accessText(row.access)}`;
   row.role="Viewer";
   row.access={...row.access,environments:row.access.environments.filter(e=>e==="test"),overrides:[]};
   row.revision++;row.accessEpoch++;
   audit(s,scope,actor,row,"Elevated privileges revoked",previous,`Viewer · ${accessText(row.access)}`,detail||undefined);
   return;
  }
  if(input.mode==="suspend"&&prior!=="Active"||input.mode==="restore"&&prior!=="Suspended")throw Error("This membership is not eligible for that action.");
  if(input.mode==="restore")allowedAccess(scope,s,actor,row.role as InviteRole,row.access);
  row.status=input.mode==="suspend"?"Suspended":input.mode==="restore"?"Active":"Removed";
  row.revision++;row.accessEpoch++;
  if(row.status==="Removed")row.access={projects:[],environments:[],overrides:[]};
  audit(s,scope,actor,row,input.mode==="suspend"?"Access suspended":input.mode==="restore"?"Access restored":"Member removed",prior,row.status,detail||undefined);
 },
 async invitation(scope:TeamScope,iid:string,revision:number,input:{kind:"resend"|"revoke";confirmed:boolean}|{kind:"edit";role:InviteRole;access:Access;confirmed:boolean},signal?:AbortSignal){
  if(!input.confirmed)throw Error("Confirm the invitation change.");
  await wait(signal);
  const s=state(scope),actor=requireManage(scope,s),row=targetInvite(scope,s,actor,iid,revision),now=Date.now(),status=invitationStatus(row,now),target={id:row.id,name:row.email};
  if(input.kind==="resend"){
   if(status!=="Pending"&&status!=="Expired")throw Error("Only pending or expired sample invitations can be resent.");
   if(now-row.sent<invitationPolicy.resendCooldown)throw Error("Wait one minute before resending this invitation.");
   duplicate(s,row.email,now,row.id);allowedAccess(scope,s,actor,row.role,row.access);charge(s,actor,1,now);
   row.sent=now;row.expires=now+invitationPolicy.validity;row.status="Pending";audit(s,scope,actor,target,"Invitation resent",status,"Pending");
  }else{
   if(status!=="Pending")throw Error("This invitation is no longer pending.");
   if(input.kind==="revoke"){row.status="Revoked";row.revoked=now;audit(s,scope,actor,target,"Invitation revoked",status,"Revoked");}
   else if(input.kind==="edit"){
    const next=allowedAccess(scope,s,actor,input.role,input.access),old=row.role+" · "+accessText(row.access);
    row.role=input.role;row.access=next;audit(s,scope,actor,target,"Invitation permissions updated",old,row.role+" · "+accessText(next));
   }
  }
  row.revision++;
 },
 async simulateAcceptance(scope:TeamScope,iid:string,revision:number,input:Acceptance,signal?:AbortSignal){
  await wait(signal);const s=state(scope),admin=requireManage(scope,s),row=targetInvite(scope,s,admin,iid,revision),now=Date.now();
  if(invitationStatus(row,now)!=="Pending")throw Error("This invitation is expired, revoked, or already used.");
  if(!input.authenticated)throw Error("Simulate signing in before continuing.");
  if(!input.emailVerified)throw Error("Simulate verifying the invited email before continuing.");
  if(canonical(input.email)!==row.email)throw Error("The verified sample email does not match the invitation.");
  duplicate(s,row.email,now,row.id);
  const name=readable(input.name,80);if(!name)throw Error("Enter a sample member name.");
  const identity={id:"usr_demo_"+id(),name};
  if(input.decision==="decline"){row.status="Revoked";row.revoked=now;audit(s,scope,identity,{id:row.id,name:row.email},"Invitation declined","Pending","Revoked");}
  else{
   const access=allowedAccess(scope,s,admin,row.role,row.access);
   row.status="Accepted";row.accepted=now;
   const member:Person={id:"mem_"+id(),userId:identity.id,workspaceId:scope.workspaceId,name,email:row.email,role:row.role,status:"Active",access,
    invitedBy:row.invitedBy,joined:now,lastActive:now,mfa:"Unknown",revision:1,accessEpoch:0};
   s.members.push(member);audit(s,scope,identity,{id:row.id,name:row.email},"Invitation accepted","Pending","Accepted");audit(s,scope,identity,member,"Member joined",undefined,row.role,accessText(access));
  }
  row.revision++;
 },
};
