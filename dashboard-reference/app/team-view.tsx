"use client";
import {useShellIntent} from "./use-shell-intent";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import * as Tabs from "@radix-ui/react-tabs";
import { useQuery,useQueryClient } from "@tanstack/react-query";
import { ArrowDown,ArrowUp,Check,ChevronLeft,ChevronRight,Ellipsis,Info,Minus,Plus,RefreshCw,Search,ShieldCheck } from "lucide-react";
import { useEffect,useMemo,useRef,useState,type ReactNode } from "react";
import { assignable,backendRoles,canManageInvite,canManageMember,DAY,envLabel,hasElevatedAccess,invitationPolicy,levelFor,permissionGroups,roleDescription,roles,teamSource,
 type Audit,type ChangeMember,type Invite,type Person,type Snapshot,type TeamScope } from "../lib/team-workspace";
import { useNotification } from "./notifications";
import { AcceptDrawer,Badge,EditAccessDrawer,InvitationDrawer,InviteConfirm,InviteDrawer,MemberConfirm,MemberDrawer,actionLabel,initials,stamp } from "./team-dialogs";
import "./team.css";

type Action={kind:"member"|"inviteDetails"|"accept";id:string}|{kind:"editMember"|"editInvite";id:string;mode:"role"|"permissions"|"access"}|
 {kind:"membership";id:string;mode:ChangeMember["mode"]}|{kind:"inviteConfirm";id:string;mode:"resend"|"revoke"}|{kind:"invite"};
type Col<T>={title:string;show:(r:T)=>ReactNode;value?:(r:T)=>string|number};
const badgeStatus=(status:string)=>status==="Active"||status==="Accepted"?"good":status==="Pending"||status==="Suspended"?"warn":status==="Revoked"?"bad":"";
function TeamTable<T extends {id:string}>({rows,cols,name,empty,initial=0,descending=false}:{rows:T[];cols:Col<T>[];name:string;empty:ReactNode;initial?:number;descending?:boolean}){
 const [sort,setSort]=useState({i:initial,asc:!descending}),[size,setSize]=useState(5),[page,setPage]=useState(1);
 const col=cols[sort.i];
 const ordered=col?.value?[...rows].sort((a,b)=>{
  const x=col.value!(a),y=col.value!(b);
  return (typeof x==="number"&&typeof y==="number"?x-y:String(x).localeCompare(String(y)))*(sort.asc?1:-1)||a.id.localeCompare(b.id);
 }):rows;
 const pages=Math.max(1,Math.ceil(rows.length/size)),current=Math.min(page,pages);
 if(!rows.length)return <div className="rl-empty">{empty}</div>;
 return <>
 <div className="table-scroll keys-scroll rl-scroll" role="region" aria-label={name} tabIndex={0}><table className="keys-table rl-table team-table">
  <thead><tr>{cols.map((c,i)=><th key={c.title} scope="col" aria-sort={!c.value?"none":sort.i===i?(sort.asc?"ascending":"descending"):"none"}>
   {c.value?<button type="button" onClick={()=>{setSort({i,asc:sort.i===i?!sort.asc:true});setPage(1);}}>
    {c.title}{sort.i===i&&(sort.asc?<ArrowUp size={12}/>:<ArrowDown size={12}/>)}</button>:c.title}
  </th>)}</tr></thead>
  <tbody>{ordered.slice((current-1)*size,current*size).map(r=><tr key={r.id}>{cols.map(c=><td key={c.title}>{c.show(r)}</td>)}</tr>)}</tbody>
 </table></div>
 <div className="rl-pager"><span>{rows.length} matching {name==="Team members"?"members":name==="Pending invitations"?"invitations":"activity records"}</span><div>
  <label>Rows per page <select value={size} onChange={e=>{setSize(Number(e.target.value));setPage(1);}}>{[5,10,25].map(n=><option key={n}>{n}</option>)}</select></label>
  <button type="button" className="icon-button" aria-label="Previous page" disabled={current===1} onClick={()=>setPage(current-1)}><ChevronLeft size={16}/></button>
  <span>Page {current} of {pages}</span><button type="button" className="icon-button" aria-label="Next page" disabled={current===pages} onClick={()=>setPage(current+1)}><ChevronRight size={16}/></button>
 </div></div>
 </>;
}
const Filter=({label,value,options,change}:{label:string;value:string;options:string[];change:(v:string)=>void})=><label>{label}<select aria-label={label} value={value} onChange={e=>change(e.target.value)}>{options.map(v=><option key={v} value={v}>{v}</option>)}</select></label>;
function Menu({label,items,select}:{label:string;items:{label:string;action:Action;disabled?:boolean}[];select:(action:Action,origin:HTMLElement|null)=>void}){
 const trigger=useRef<HTMLButtonElement>(null),moved=useRef(false);
 return <Dropdown.Root onOpenChange={v=>{if(v)moved.current=false;}}><Dropdown.Trigger asChild><button type="button" className="icon-button key-action-trigger" aria-label={label} ref={trigger}><Ellipsis size={17}/></button></Dropdown.Trigger>
  <Dropdown.Portal><Dropdown.Content className="key-action-menu rl-menu" sideOffset={4} align="end" collisionPadding={8} onCloseAutoFocus={e=>{if(moved.current)e.preventDefault();}}>
   {items.map(x=><Dropdown.Item key={x.label} className={"key-action-item "+(/^(Remove|Revoke)/.test(x.label)?"key-action-delete":"")} disabled={x.disabled}
     onSelect={()=>{moved.current=true;select(x.action,trigger.current);}}>{x.label}</Dropdown.Item>)}
  </Dropdown.Content></Dropdown.Portal></Dropdown.Root>;
}
function memberItems(scope:TeamScope,data:Snapshot,member:Person,more=false){
 const rows:{label:string;action:Action;disabled?:boolean}[]=more?[]:[{label:"View member",action:{kind:"member",id:member.id}}];
 if(canManageMember(scope,data.actor,member)){
  rows.push({label:"Change role",action:{kind:"editMember",id:member.id,mode:"role"}},
   {label:"Manage permissions",action:{kind:"editMember",id:member.id,mode:"permissions"}},
   {label:"Manage environment access",action:{kind:"editMember",id:member.id,mode:"access"}});
  if(hasElevatedAccess(member))rows.push({label:actionLabel("revoke"),action:{kind:"membership",id:member.id,mode:"revoke"}});
  const mode=member.status==="Active"?"suspend":"restore";
  rows.push({label:actionLabel(mode),action:{kind:"membership",id:member.id,mode}},
   {label:"Remove member",action:{kind:"membership",id:member.id,mode:"remove"}});
 }
 return rows;
}
function invitationItems(scope:TeamScope,data:Snapshot,i:Invite,more=false){
 const rows:{label:string;action:Action;disabled?:boolean}[]=more?[]:[{label:"View invitation",action:{kind:"inviteDetails",id:i.id}}];
 if(canManageInvite(scope,data.actor,i)){
  if(i.status==="Pending"||i.status==="Expired"){
   const cooldown=data.now-i.sent<invitationPolicy.resendCooldown;
   rows.push({label:cooldown?"Resend available after one minute":"Resend invitation",action:{kind:"inviteConfirm",id:i.id,mode:"resend"},disabled:cooldown});
  }
  if(i.status==="Pending")rows.push({label:"Edit invitation permissions",action:{kind:"editInvite",id:i.id,mode:"permissions"}},
   {label:"Revoke invitation",action:{kind:"inviteConfirm",id:i.id,mode:"revoke"}});
 }
 return rows;
}
type BaseTab={scope:TeamScope;data:Snapshot;select:(action:Action,origin:HTMLElement|null)=>void};
function Members({scope,data,select}:BaseTab){
 const [search,setSearch]=useState(""),[role,setRole]=useState("All roles"),[status,setStatus]=useState("All statuses"),[env,setEnv]=useState("All access");
 const query=search.trim().toLowerCase(), clear=()=>{setSearch("");setRole("All roles");setStatus("All statuses");setEnv("All access");};
 const rows=data.members.filter(x=>(!query||`${x.name} ${x.email}`.toLowerCase().includes(query))&&(role==="All roles"||role===x.role)&&
   (status==="All statuses"||status===x.status)&&(env==="All access"||env===envLabel(x.access)));
 const cols:Col<Person>[]=[
  {title:"Member",value:r=>r.name,show:r=><button className="team-person rl-row-link" type="button" onClick={e=>select({kind:"member",id:r.id},e.currentTarget)}>
   <span className="avatar team-avatar" aria-hidden="true">{initials(r.name)}</span><span><strong>{r.name}</strong><small className="muted">{r.email}</small></span>
  </button>},
  {title:"Role",value:r=>roles.indexOf(r.role),show:r=><Badge tone={r.role==="Owner"?"rl-redirect":""}>{r.role}</Badge>},
  {title:"Environment access",value:r=>envLabel(r.access),show:r=><Badge tone={r.access.environments.includes("live")?"rl-redirect":""}>{envLabel(r.access)}</Badge>},
  {title:"Status",value:r=>r.status,show:r=><Badge tone={badgeStatus(r.status)}>{r.status}</Badge>},
  {title:"Joined",value:r=>r.joined,show:r=>stamp(r.joined)},
  {title:"Last active",value:r=>r.lastActive??0,show:r=>stamp(r.lastActive)},
  {title:"Actions",show:r=><Menu label={"Actions for "+r.name} items={memberItems(scope,data,r)} select={select}/>},
 ];
 return <section className="panel keys-panel team-panel" aria-labelledby="team-members-heading">
  <div className="card-head us-section-head"><div><h2 id="team-members-heading">Team members</h2><p className="muted">Manage who has access to your developer workspace.</p></div><span className="pill">{data.members.length} members</span></div>
  <div className="team-filters">
   <label className="rl-search team-search"><Search size={16}/><span className="sr-only">Search members</span><input type="search" placeholder="Search by name or email…" value={search} onChange={e=>setSearch(e.target.value)}/></label>
   <Filter label="Role" value={role} options={["All roles",...roles]} change={setRole}/>
   <Filter label="Status" value={status} options={["All statuses","Active","Suspended"]} change={setStatus}/>
   <Filter label="Environment access" value={env} options={["All access","Test only","Test & Live","Live only"]} change={setEnv}/>
  </div>
  {data.members.length===1&&<p className="state">You’re the only member of this workspace. {assignable(scope,data.actor).length>0&&<button className="text-link" type="button" onClick={e=>select({kind:"invite"},e.currentTarget)}>Invite member</button>}</p>}
  <TeamTable key={JSON.stringify([search,role,status,env])} rows={rows} cols={cols} name="Team members" initial={1}
   empty={<><strong>No team members match your filters.</strong><button type="button" className="secondary" onClick={clear}>Clear filters</button></>}/>
 </section>;
}
function Invitations({scope,data,select}:BaseTab){
 const [search,setSearch]=useState(""),[role,setRole]=useState("All roles"),[status,setStatus]=useState("All statuses"),[date,setDate]=useState("Any date");
 const rows=data.invitations.filter(i=>i.email.includes(search.trim().toLowerCase())&&(role==="All roles"||i.role===role)&&(status==="All statuses"||i.status===status)&&
  (date==="Any date"||i.created>=data.now-(date==="Last 7 days"?7:30)*DAY));
 const pending=data.invitations.filter(i=>i.status==="Pending").length;
 const cols:Col<Invite>[]=[
  {title:"Invited email",value:r=>r.email,show:r=><button type="button" className="text-link rl-row-link" onClick={e=>select({kind:"inviteDetails",id:r.id},e.currentTarget)}>{r.email}</button>},
  {title:"Role",value:r=>roles.indexOf(r.role),show:r=><Badge>{r.role}</Badge>},
  {title:"Environment access",value:r=>envLabel(r.access),show:r=><Badge tone={r.access.environments.includes("live")?"rl-redirect":""}>{envLabel(r.access)}</Badge>},
  {title:"Invited by",value:r=>r.invitedBy,show:r=>data.members.find(m=>m.id===r.invitedBy)?.name??"Sample administrator"},
  {title:"Sent date",value:r=>r.sent,show:r=>stamp(r.sent)},
  {title:"Expires",value:r=>r.expires,show:r=>stamp(r.expires)},
  {title:"Status",value:r=>r.status,show:r=><Badge tone={badgeStatus(r.status)}>{r.status}</Badge>},
  {title:"Actions",show:r=><Menu label={"Actions for "+r.email} items={invitationItems(scope,data,r)} select={select}/>},
 ];
 return <section className="panel keys-panel team-panel" aria-labelledby="team-invites-heading">
  <div className="card-head us-section-head"><div><h2 id="team-invites-heading">Pending invitations</h2><p className="muted">Track open invitations and their history. No email is sent from this preview.</p></div><span className="pill warn">{pending} pending</span></div>
  <div className="team-filters">
   <label className="rl-search team-search"><Search size={16}/><span className="sr-only">Search invitations</span><input type="search" placeholder="Search invited email…" value={search} onChange={e=>setSearch(e.target.value)}/></label>
   <Filter label="Invited role" value={role} options={["All roles",...roles.slice(1)]} change={setRole}/>
   <Filter label="Invitation status" value={status} options={["All statuses","Pending","Accepted","Expired","Revoked"]} change={setStatus}/>
   <Filter label="Invitation date" value={date} options={["Any date","Last 7 days","Last 30 days"]} change={setDate}/>
  </div>
  {!pending&&<p className="state">No pending invitations.</p>}
  <TeamTable key={JSON.stringify([search,role,status,date])} rows={rows} cols={cols} name="Pending invitations" initial={4} descending
   empty={<><strong>No invitations match your filters.</strong><button type="button" className="secondary" onClick={()=>{setSearch("");setRole("All roles");setStatus("All statuses");setDate("Any date");}}>Clear filters</button></>}/>
 </section>;
}
function Roles(){
 return <section className="panel keys-panel team-panel" aria-labelledby="team-roles-heading">
  <div className="card-head us-section-head"><div><h2 id="team-roles-heading">Roles &amp; permissions</h2><p className="muted">Compare the five sample roles. The production API must authorize all actions independently.</p></div><Badge>System roles</Badge></div>
  <div className="team-role-grid">{roles.map(role=><section key={role}><h3>{role}</h3><code>{backendRoles[role]}</code><p className="muted">{roleDescription[role]}</p></section>)}</div>
  <div className="team-legend"><span><Check size={14}/> Included</span><span><ShieldCheck size={14}/> Explicit scope required</span><span><Minus size={14}/> Not included</span></div>
  <div className="table-scroll team-matrix-scroll" role="region" aria-label="Permission comparison" tabIndex={0}>
   <table className="team-small-table team-matrix"><thead><tr><th scope="col">Permission</th>{roles.map(r=><th key={r} scope="col">{r}</th>)}</tr></thead>
   {permissionGroups.map(([group,rows])=><tbody key={group}><tr className="team-matrix-group"><th scope="rowgroup" colSpan={6}>{group}</th></tr>
    {rows.map(([id,label])=><tr key={id}><th scope="row">{label}</th>{roles.map(r=>{
     const mark=levelFor(r,id);const Icon=mark==="y"?Check:mark==="r"?ShieldCheck:Minus;
     return <td key={r}><Icon className={mark==="y"?"team-allow":mark==="r"?"team-restrict":"muted"} aria-hidden="true" size={15}/>
      <span className="sr-only">{mark==="y"?"Included":mark==="r"?"Explicit scope required":"Not included"}</span></td>;
    })}</tr>)}
   </tbody>)}</table>
  </div>
  <p className="muted team-footnote">Project and environment grants constrain these permissions. Stored plaintext keys are never retrievable. Ownership transfer is not enabled on this static preview.</p>
 </section>;
}
function ActivityTab({data}:{data:Snapshot}){
 const [search,setSearch]=useState(""),[actor,setActor]=useState("All actors"),[action,setAction]=useState("All actions"),[date,setDate]=useState("Any date"),[target,setTarget]=useState("All targets");
 const rows=data.audit.filter(r=>(actor==="All actors"||r.actor===actor)&&(action==="All actions"||r.action===action)&&
  (target==="All targets"||r.target===target)&&(date==="Any date"||r.at>=data.now-(date==="Last 7 days"?7:30)*DAY)&&
  (!search.trim()||`${r.actor} ${r.action} ${r.target} ${r.previous??""} ${r.next??""} ${r.detail??""}`.toLowerCase().includes(search.trim().toLowerCase())));
 const options=(label:string,k:"actor"|"action"|"target")=>[label,...new Set(data.audit.map(a=>a[k]).sort())];
 const cols:Col<Audit>[]=[
  {title:"Action",value:r=>r.action,show:r=><strong>{r.action}</strong>},{title:"Performed by",value:r=>r.actor,show:r=>r.actor},
  {title:"Target",value:r=>r.target,show:r=>r.target},
  {title:"Details",show:r=><span className="team-audit-detail">{r.previous??"—"}{r.next?" → "+r.next:""}{r.detail&&<small className="muted">{r.detail}</small>}</span>},
  {title:"Timestamp",value:r=>r.at,show:r=>stamp(r.at)},
 ];
 return <section className="panel keys-panel team-panel" aria-labelledby="team-activity-heading">
  <div className="card-head us-section-head"><div><h2 id="team-activity-heading">Team activity</h2><p className="muted">Workspace audit history. Records can’t be edited or deleted here.</p></div></div>
  <div className="team-filters team-activity-filters">
   <label className="rl-search team-search"><Search size={16}/><span className="sr-only">Search activity</span><input type="search" placeholder="Search audit activity…" value={search} onChange={e=>setSearch(e.target.value)}/></label>
   <Filter label="Activity date" value={date} options={["Any date","Last 7 days","Last 30 days"]} change={setDate}/>
   <Filter label="Actor" value={actor} options={options("All actors","actor")} change={setActor}/>
   <Filter label="Action type" value={action} options={options("All actions","action")} change={setAction}/>
   <Filter label="Target member" value={target} options={options("All targets","target")} change={setTarget}/>
  </div>
  <TeamTable key={JSON.stringify([search,actor,action,target,date])} rows={rows} cols={cols} name="Team activity" initial={4} descending
   empty={<><strong>No matching team activity.</strong><button type="button" className="secondary" onClick={()=>{setSearch("");setActor("All actors");setAction("All actions");setTarget("All targets");setDate("Any date");}}>Clear filters</button></>}/>
 </section>;
}
export function TeamView({scope}:{scope:TeamScope}){
 const queryClient=useQueryClient(),notify=useNotification();
 const [tab,setTab]=useState("members"),[action,setAction]=useState<Action|null>(null),[busy,setBusy]=useState(false);
 const origin=useRef<HTMLElement|null>(null),inviteButton=useRef<HTMLButtonElement>(null),job=useRef<AbortController|null>(null), alive=useRef(false);
 const key=useMemo(()=>["team-workspace",scope.workspaceId,scope.actorId,scope.manage], [scope.workspaceId,scope.actorId,scope.manage]);
 const query=useQuery({queryKey:key,queryFn:({signal})=>teamSource.read(scope,signal),refetchInterval:30000,retry:false});
 const data=query.data;
 useEffect(()=>{alive.current=true;return ()=>{alive.current=false;job.current?.abort();};},[]);
 const pending=data?.invitations.filter(i=>i.status==="Pending").length??0;
 const draftId=action&&"id" in action?action.id:null;
 const member=data?.members.find(r=>r.id===draftId), invitation=data?.invitations.find(r=>r.id===draftId);
 const select=(next:Action,trigger:HTMLElement|null)=>{if(busy)return;if(trigger)origin.current=trigger;setAction(next);};
 useShellIntent("action",!!data,value=>{
  if(value!=="invite"||!inviteButton.current)return false;
  select({kind:"invite"},inviteButton.current);return true;
 });
 const continueWith=(next:Action)=>{if(!busy)setAction(next);};
 const close=()=>setAction(null);
 const restore=()=>{if(origin.current?.isConnected)origin.current.focus();else inviteButton.current?.focus();};
 async function run(fn:(signal:AbortSignal)=>Promise<void|number>,message:string|((value:void|number)=>string),nextTab?:string){
  if(job.current)throw Error("A team update is already in progress.");
  const ac=new AbortController();job.current=ac;setBusy(true);
  try{
   const value=await fn(ac.signal);if(ac.signal.aborted||!alive.current)return;
   await queryClient.invalidateQueries({queryKey:key});if(ac.signal.aborted||!alive.current)return;
   close();if(nextTab)setTab(nextTab);notify("success",typeof message==="function"?message(value):message);
  }catch(err){if(!ac.signal.aborted&&alive.current){notify("error",err instanceof Error?err.message:"Unable to update team information.");void query.refetch();throw err;}}
  finally{job.current=null;if(alive.current)setBusy(false);}
 }
 const base=data?{scope,data,busy,close,restore}:null;
 const canInvite=data&&assignable(scope,data.actor).length>0;
 const canSeeAudit=data&&scope.manage&&(data.actor.role==="Owner"||data.actor.role==="Administrator");
 return <div className="rl-page team-page">
  <header className="keys-heading rl-heading"><div className="page-heading"><h1>Team</h1><p>Manage team members, invitations and access to your developer workspace.</p>
   <p className="team-workspace-name"><strong>{scope.workspaceName}</strong><span> Workspace-level access</span></p></div>
   <div className="rl-actions"><button className="secondary" type="button" disabled={query.isFetching} onClick={()=>void query.refetch()}><RefreshCw size={15}/> Refresh</button>
    {canInvite&&<button ref={inviteButton} className="primary" type="button" onClick={e=>select({kind:"invite"},e.currentTarget)}><Plus size={16}/> Invite member</button>}
   </div>
  </header>
  <p className="team-boundary muted"><Info size={15}/> Membership is shared across Test and Live. Changes are simulated; no email is sent and no real workspace access changes.</p>
  {query.isError?<section className="panel team-panel"><p className="state" role="alert">Unable to load team information. <button type="button" className="text-link" onClick={()=>void query.refetch()}>Retry</button></p></section>:
   !data?<section className="panel team-panel"><div className="rl-loading-table" role="status" aria-label="Loading team, invitations and permissions">
    {Array.from({length:6},(_,i)=><span className="rl-skeleton" key={i}/>)}</div></section>:
    <Tabs.Root value={tab} onValueChange={setTab}><Tabs.List className="pg-tab-list team-tabs team-main-tabs" aria-label="Team sections">
     <Tabs.Trigger value="members">Members <span>{data.members.length}</span></Tabs.Trigger>
     <Tabs.Trigger value="invitations">Invitations <span>{pending}</span></Tabs.Trigger>
     <Tabs.Trigger value="roles">Roles &amp; permissions</Tabs.Trigger><Tabs.Trigger value="activity">Activity</Tabs.Trigger>
    </Tabs.List>
    <Tabs.Content value="members"><Members scope={scope} data={data} select={select}/></Tabs.Content>
    <Tabs.Content value="invitations">{canSeeAudit?<Invitations scope={scope} data={data} select={select}/>:<p className="state">You don’t have permission to view invitations.</p>}</Tabs.Content>
    <Tabs.Content value="roles"><Roles/></Tabs.Content>
    <Tabs.Content value="activity">{canSeeAudit?<ActivityTab data={data}/>:<p className="state">You don’t have permission to view team activity.</p>}</Tabs.Content>
   </Tabs.Root>}
  {base&&action?.kind==="invite"&&<InviteDrawer {...base} submit={draft=>run(signal=>teamSource.invite(scope,draft,signal),count=>String(count)+" sample invitation"+(count===1?"":"s")+" created. No email was sent.","invitations")}/>}
  {base&&member&&action?.kind==="member"&&<MemberDrawer scope={scope} data={base.data} member={member} allowed={canManageMember(scope,base.data.actor,member)}
   close={close} restore={restore} edit={mode=>continueWith({kind:"editMember",id:member.id,mode})}
   menu={memberItems(scope,base.data,member,true).length>0&&<Menu label="More member actions" items={memberItems(scope,base.data,member,true)} select={next=>continueWith(next)}/>}/>}
  {base&&member&&action?.kind==="editMember"&&<EditAccessDrawer {...base} record={member} mode={action.mode} submit={(role,access)=>run(
   signal=>teamSource.changeAccess(scope,member.id,member.revision,role,access,true,signal),"Sample member access updated.")}/>}
  {base&&member&&action?.kind==="membership"&&<MemberConfirm person={member} mode={action.mode} busy={busy} close={close} restore={restore}
   submit={reason=>run(signal=>teamSource.membership(scope,{mode:action.mode,id:member.id,revision:member.revision,reason},true,signal),
    action.mode==="revoke"?"Elevated privileges revoked in the sample workspace.":action.mode==="suspend"?"Sample member access suspended.":action.mode==="restore"?"Sample member access restored.":"Sample member removed. Shared resources were retained.")}/>}
  {base&&invitation&&action?.kind==="inviteDetails"&&<InvitationDrawer data={base.data} invite={invitation} close={close} restore={restore}
   menu={invitationItems(scope,base.data,invitation,true).length>0&&<Menu label="More invitation actions" items={invitationItems(scope,base.data,invitation,true)} select={next=>continueWith(next)}/>}
   simulate={invitation.status==="Pending"&&canManageInvite(scope,base.data.actor,invitation)?()=>continueWith({kind:"accept",id:invitation.id}):undefined}/>}
  {base&&invitation&&action?.kind==="editInvite"&&<EditAccessDrawer {...base} record={invitation} mode={action.mode} submit={(role,access)=>run(
   signal=>teamSource.invitation(scope,invitation.id,invitation.revision,{kind:"edit",role,access,confirmed:true},signal),"Sample invitation permissions updated.")}/>}
  {base&&invitation&&action?.kind==="inviteConfirm"&&<InviteConfirm invite={invitation} kind={action.mode} busy={busy} close={close} restore={restore}
   submit={()=>run(signal=>teamSource.invitation(scope,invitation.id,invitation.revision,{kind:action.mode,confirmed:true},signal),
    action.mode==="resend"?"Sample invitation resent. No email was sent.":"Sample invitation revoked.")}/>}
  {base&&invitation&&action?.kind==="accept"&&<AcceptDrawer invite={invitation} busy={busy} close={close} restore={restore}
   submit={input=>run(signal=>teamSource.simulateAcceptance(scope,invitation.id,invitation.revision,input,signal),
    input.decision==="accept"?"Sample invitation accepted and membership created.":"Sample invitation declined.",input.decision==="accept"?"members":"invitations")}/>}
 </div>;
}
