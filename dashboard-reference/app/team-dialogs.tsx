"use client";
import * as Dialog from "@radix-ui/react-dialog";
import * as Tabs from "@radix-ui/react-tabs";
import { Check,Clock,LockKeyhole,X } from "lucide-react";
import { useRef,useState,type FormEvent,type ReactNode } from "react";
import { assignable,effectivePermissions,envLabel,invitationPolicy,newAccess,permissionGroups,permissionText,roleDescription,
 type Acceptance,type Access,type ChangeMember,type Invite,type InviteDraft,type InviteRole,type Person,type Snapshot,type TeamScope } from "../lib/team-workspace";
import { NotificationSlot } from "./notifications";
import { Pairs,time } from "./request-log-detail";

export const stamp=(n:number|null)=>n===null?"—":time(n);
export const initials=(s:string)=>s.trim().split(/\s+/).slice(0,2).map(w=>w[0]?.toUpperCase()??"").join("");
export const actionLabel=(mode:ChangeMember["mode"])=>mode==="revoke"?"Revoke elevated privileges":mode==="suspend"?"Suspend access":mode==="restore"?"Restore access":"Remove member";
export function Badge({children,tone=""}:{children:ReactNode;tone?:string}){return <span className={"pill "+tone}>{children}</span>;}
export function TeamDialog({title,description,close,restore,children,drawer=true,wide=false,busy=false}:{title:string;description:string;close:()=>void;restore:()=>void;children:ReactNode;drawer?:boolean;wide?:boolean;busy?:boolean}){
 return <Dialog.Root open onOpenChange={open=>{if(!open&&!busy)close();}}><Dialog.Portal><Dialog.Overlay className="overlay"/>
  <Dialog.Content className={"dialog team-dialog "+(drawer?"dialog-detail team-drawer ":"team-modal ")+(wide?"team-wide":"")} onCloseAutoFocus={e=>{e.preventDefault();restore();}}>
   <div className="card-head"><Dialog.Title>{title}</Dialog.Title><Dialog.Close type="button" className="icon-button" aria-label="Close team dialog" disabled={busy}><X size={18}/></Dialog.Close></div>
   <Dialog.Description className="muted">{description}</Dialog.Description>{children}<NotificationSlot/>
  </Dialog.Content></Dialog.Portal></Dialog.Root>;
}
function AccessFields({scope,data,role,access,setRole,setAccess,includeOverrides,mode}:{scope:TeamScope;data:Snapshot;role:InviteRole;access:Access;
 setRole:(role:InviteRole)=>void;setAccess:(access:Access)=>void;includeOverrides:boolean;mode?:"permissions"|"access"|"role"}){
 const allowedRoles=assignable(scope,data.actor);
 const actorProjects=data.actor.access.projects;
 const selected=access.projects;
 const roleOptions=permissionGroups.flatMap(([,rows])=>rows.filter(([, ,flags])=>flags[["Owner","Administrator","Developer","Analyst","Viewer"].indexOf(role)]==="r").map(([id,label])=>({id,label})));
 const allowed=effectivePermissions(data.actor.role,data.actor.access);
 const updateEnv=(v:"test"|"live",on:boolean)=>setAccess({...access,environments:on?[...access.environments,v]:access.environments.filter(e=>e!==v)});
 return <>
  <label>Role<select value={role} onChange={e=>{
   const value=e.target.value as InviteRole;setRole(value);setAccess({...access,overrides:[]});
  }}>{allowedRoles.map(r=><option key={r}>{r}</option>)}</select></label>
  <fieldset className="team-fieldset"><legend>Project access</legend>
   <label className="team-check"><input type="radio" name="project-scope" checked={selected==="all"} disabled={actorProjects!=="all"}
    onChange={()=>setAccess({...access,projects:"all"})}/> All projects</label>
   <label className="team-check"><input type="radio" name="project-scope" checked={selected!=="all"}
    onChange={()=>setAccess({...access,projects:data.projects.filter(p=>actorProjects==="all"||actorProjects.includes(p.id)).slice(0,1).map(p=>p.id)})}/> Selected projects</label>
   {selected!=="all"&&<div className="team-check-grid">{data.projects.filter(p=>actorProjects==="all"||actorProjects.includes(p.id)).map(p=><label className="team-check" key={p.id}>
    <input type="checkbox" checked={selected.includes(p.id)} onChange={e=>setAccess({...access,projects:e.target.checked?[...selected,p.id]:selected.filter(id=>id!==p.id)})}/> {p.name}
   </label>)}</div>}
  </fieldset>
  <fieldset className="team-fieldset"><legend>Environment access</legend><div className="team-check-grid">
   <label className="team-check"><input type="checkbox" checked={access.environments.includes("test")} disabled={!data.actor.access.environments.includes("test")} onChange={e=>updateEnv("test",e.target.checked)}/> Test mode access</label>
   <label className="team-check"><input type="checkbox" checked={access.environments.includes("live")} disabled={!data.actor.access.environments.includes("live")} onChange={e=>updateEnv("live",e.target.checked)}/> Live mode access</label>
  </div></fieldset>
  {includeOverrides&&<fieldset className="team-fieldset"><legend>Explicit permission scopes</legend>
   {roleOptions.length?<div className="team-check-grid">{roleOptions.map(p=><label className="team-check" key={p.id}>
    <input type="checkbox" checked={access.overrides.includes(p.id)} disabled={!allowed.includes(p.id)} onChange={e=>setAccess({...access,
     overrides:e.target.checked?[...access.overrides,p.id]:access.overrides.filter(k=>k!==p.id)})}/> {p.label}
   </label>)}</div>:<p className="muted">This sample role has no restricted permissions to opt into.</p>}
  </fieldset>}
  <section className="team-scope-preview" aria-label="Permission preview">
   <strong>Permission preview · {role}</strong><p>{roleDescription[role]}</p>
   <small>{envLabel(access)} · {selected==="all"?"All projects":selected.length+" selected projects"} · {effectivePermissions(role,access).length} effective permission entries</small>
   <details><summary>See effective permissions</summary><ul>{effectivePermissions(role,access).map(p=><li key={p}>{permissionText(p)}</li>)}</ul></details>
   {access.environments.includes("live")&&<small className="team-security-note"><LockKeyhole size={13}/> Live access here affects sample membership only.</small>}
  </section>
 </>;
}
function Submit({busy,label}:{busy:boolean;label:string}){
 return <div className="inline team-form-actions"><Dialog.Close className="secondary" disabled={busy}>Cancel</Dialog.Close><button className="primary" type="submit" disabled={busy}>{busy?"Please wait…":label}</button></div>;
}
type FormBase={scope:TeamScope;data:Snapshot;busy:boolean;close:()=>void;restore:()=>void};
export function InviteDrawer({scope,data,busy,close,restore,submit}:FormBase & {submit:(d:InviteDraft)=>Promise<void>}) {
 const [emails,setEmails]=useState(""),[role,setRole]=useState<InviteRole>("Developer"),[access,setAccess]=useState<Access>(()=>({...newAccess(),projects:data.actor.access.projects==="all"?"all":data.actor.access.projects.slice(0,1)})),[message,setMessage]=useState(""),[error,setError]=useState("");
 const guard=useRef(false);
 async function send(e:FormEvent){
  e.preventDefault();if(guard.current)return;guard.current=true;setError("");
  try{await submit({emails,role,access,message});}catch(err){setError(err instanceof Error?err.message:"Unable to create invitations.");}
  finally{guard.current=false;}
 }
 return <TeamDialog title="Invite team member" description="Invite a developer or collaborator to your PesaGuard workspace. This preview does not send email." close={close} restore={restore} busy={busy}>
  <form className="form team-form" onSubmit={e=>void send(e)}>
   <label>Email addresses<textarea required maxLength={2048} value={emails} placeholder="teammate@example.invalid" onChange={e=>setEmails(e.target.value)}/><small>Separate up to eight addresses with commas or new lines.</small></label>
   <AccessFields scope={scope} data={data} role={role} access={access} setRole={setRole} setAccess={setAccess} includeOverrides={false}/>
   <label>Personal message (optional)<textarea maxLength={500} value={message} onChange={e=>setMessage(e.target.value)}/><small>{message.length} / 500</small></label>
   <p className="muted"><Clock size={14} aria-hidden="true"/> Sample invitations expire in {invitationPolicy.validity/86400000} days.</p>
   {error&&<p role="alert" className="rl-invalid">{error}</p>}<Submit busy={busy} label="Create sample invitation"/>
  </form>
 </TeamDialog>;
}
export function EditAccessDrawer({scope,data,busy,close,restore,record,mode,submit}:FormBase & {
 record:Person|Invite;mode:"permissions"|"access"|"role";submit:(role:InviteRole,access:Access)=>Promise<void>;
}){
 const [role,setRole]=useState<InviteRole>(record.role as InviteRole),[access,setAccess]=useState<Access>(()=>structuredClone(record.access));
 const [review,setReview]=useState(false),[error,setError]=useState("");const lock=useRef(false);
 const member="name" in record;
 const prior=effectivePermissions(record.role,record.access),next=effectivePermissions(role,access);
 const added=next.filter(id=>!prior.includes(id)),removed=prior.filter(id=>!next.includes(id));
 const projects=access.projects==="all"?"All projects":data.projects.filter(p=>access.projects!=="all"&&access.projects.includes(p.id)).map(p=>p.name).join(", ");
 async function send(e:FormEvent){
  e.preventDefault();setError("");
  if(!access.environments.length||access.projects!=="all"&&!access.projects.length){setError("Select at least one project and environment.");return;}
  if(!review){setReview(true);return;}
  if(lock.current)return;lock.current=true;
  try{await submit(role,access);}catch(err){setError(err instanceof Error?err.message:"Unable to apply access changes.");}finally{lock.current=false;}
 }
 return <TeamDialog title={member?"Edit member access":"Edit invitation permissions"} description={member?record.name+" · current role: "+record.role:record.email+" · current role: "+record.role} close={close} restore={restore} busy={busy}>
  <form className="form team-form" onSubmit={e=>void send(e)}>
   {!review?<AccessFields scope={scope} data={data} role={role} access={access} setRole={setRole} setAccess={setAccess} includeOverrides={true} mode={mode}/>:
    <section className="team-scope-preview" aria-label="Confirm access changes">
     <h3>Confirm access changes</h3><Pairs items={{"Previous role":record.role,"New role":role,Projects:projects,Environments:envLabel(access),
      "Added permissions":added.length?added.map(permissionText).join(", "):"None","Removed permissions":removed.length?removed.map(permissionText).join(", "):"None"}}/>
     <p className="muted">This changes sample access only. Production requires a fresh authorization and step-up check where applicable.</p>
    </section>}
   {error&&<p role="alert" className="rl-invalid">{error}</p>}
   {review&&!busy&&<button type="button" className="text-link team-back" onClick={()=>{setReview(false);setError("");}}>Back to edit</button>}
   <Submit busy={busy} label={review?"Confirm access changes":"Review access changes"}/>
  </form>
 </TeamDialog>;
}
export function MemberDrawer({scope,data,member,allowed,close,restore,menu,edit}:{scope:TeamScope;data:Snapshot;member:Person;
 allowed:boolean;close:()=>void;restore:()=>void;menu:ReactNode;edit:(mode:"permissions"|"access")=>void}){
 const effective=effectivePermissions(member.role,member.access,member.status),projects=member.access.projects==="all"?data.projects:data.projects.filter(p=>member.access.projects.includes(p.id));
 return <TeamDialog title={member.name} description={member.email+" · "+member.role+" · "+member.status} close={close} restore={restore} wide>
  <div className="team-person-banner"><span className="avatar team-avatar">{initials(member.name)}</span><strong>{member.name}</strong><Badge>{member.role}</Badge><Badge tone={member.status==="Active"?"good":"warn"}>{member.status}</Badge>{menu}</div>
  <Tabs.Root defaultValue="overview"><Tabs.List className="pg-tab-list team-tabs" aria-label="Member views">
   {[["overview","Overview"],["permissions","Permissions"],["projects","Projects"],["activity","Activity"]].map(([k,label])=><Tabs.Trigger key={k} value={k}>{label}</Tabs.Trigger>)}
  </Tabs.List>
  <Tabs.Content value="overview" className="team-drawer-content"><Pairs items={{"Member ID":member.id,"Full name":member.name,"Email":member.email,"Workspace role":member.role,Status:member.status,Joined:stamp(member.joined),
   "Invited by":data.members.find(x=>x.id===member.invitedBy)?.name??"Sample workspace owner","Last active":stamp(member.lastActive),
   "Environment access":envLabel(member.access),"Project access":member.access.projects==="all"?"All projects":projects.map(p=>p.name).join(", "),
   "MFA status":member.mfa==="Unknown"?"Not available":member.mfa}}/>
   {member.role==="Owner"&&<p className="team-security-note"><LockKeyhole size={15}/> Ownership transfer is unavailable in this preview. Production requires verified step-up authentication.</p>}
  </Tabs.Content>
  <Tabs.Content value="permissions" className="team-drawer-content">
   <p className="muted">Role permissions are limited to {envLabel(member.access)} and {member.access.projects==="all"?"all workspace projects":"the assigned projects"}. Suspended members have no effective access.</p>
   {allowed&&<button type="button" className="secondary" onClick={()=>edit("permissions")}>Edit permissions</button>}
   {permissionGroups.map(([group,rows])=>{
    const available=rows.filter(([id])=>effective.includes(id));
    return available.length?<section key={group} className="team-perm-group"><h3>{group}</h3><ul>
     {available.map(([id,label])=><li key={id}><Check size={14}/>{label}<small>{member.access.overrides.includes(id)?"Explicit scope":"Role-based"}</small></li>)}
    </ul></section>:null;
   })}
   {!effective.length&&<p className="state">No effective permissions while access is suspended.</p>}
  </Tabs.Content>
  <Tabs.Content value="projects" className="team-drawer-content">
   <p className="muted">Workspace: {scope.workspaceName}</p>
   {allowed&&<button type="button" className="secondary" onClick={()=>edit("access")}>Update project access</button>}
   <div className="table-scroll" role="region" aria-label="Assigned projects" tabIndex={0}><table className="team-small-table"><thead><tr>{["Project","Identifier","Assigned access","Environment","Access status"].map(x=><th key={x} scope="col">{x}</th>)}</tr></thead>
    <tbody>{projects.map(p=><tr key={p.id}><td>{p.name}</td><td><code>{p.id}</code></td><td>{member.role}</td><td>{envLabel(member.access)}</td><td><Badge tone={member.status==="Active"?"good":"warn"}>{member.status}</Badge></td></tr>)}</tbody></table></div>
  </Tabs.Content>
  <Tabs.Content value="activity" className="team-drawer-content">
   <MemberActivity data={data} id={member.id}/>
  </Tabs.Content>
  </Tabs.Root>
 </TeamDialog>;
}
export function MemberActivity({data,id}:{data:Snapshot;id:string}){
 const rows=data.audit.filter(x=>x.targetId===id||x.actorId===id);
 return rows.length?<ol className="rl-timeline">{rows.map(a=><li key={a.id}><div><strong>{a.action}</strong><br/><small>{a.actor}{a.previous?" · "+a.previous:""}{a.next?" → "+a.next:""}</small>
  {a.detail&&<p className="muted break">{a.detail}</p>}</div><time dateTime={new Date(a.at).toISOString()}>{stamp(a.at)}</time></li>)}</ol>:<p className="state">No sample activity is recorded.</p>;
}
export function InvitationDrawer({data,invite,close,restore,menu,simulate}:{data:Snapshot;invite:Invite;close:()=>void;restore:()=>void;menu:ReactNode;simulate?:()=>void}){
 const p=invite.access.projects;
 const projects=p==="all"?"All projects":data.projects.filter(x=>p.includes(x.id)).map(x=>x.name).join(", ");
 return <TeamDialog title="Invitation details" description={invite.email+" · "+invite.status} close={close} restore={restore} wide>
  <div className="team-person-banner"><Badge>{invite.role}</Badge><Badge tone={invite.status==="Pending"?"warn":invite.status==="Accepted"?"good":""}>{invite.status}</Badge>{menu}</div>
  <Pairs items={{"Invitation reference":invite.id,"Invited email":invite.email,Role:invite.role,Projects:projects,"Environment access":envLabel(invite.access),Status:invite.status,
   "Invited by":data.members.find(x=>x.id===invite.invitedBy)?.name??"Sample workspace owner","Last simulated send":stamp(invite.sent),Expires:stamp(invite.expires),
   Accepted:stamp(invite.accepted),Revoked:stamp(invite.revoked),"Personal message":invite.message||"None"}}/>
  {simulate&&<button className="secondary" type="button" onClick={simulate}>Preview acceptance</button>}
  <h3>Invitation activity</h3><MemberActivity data={data} id={invite.id}/>
 </TeamDialog>;
}
export function AcceptDrawer({invite,busy,close,restore,submit}:{invite:Invite;busy:boolean;close:()=>void;restore:()=>void;submit:(input:Acceptance)=>Promise<void>}){
 const [email,setEmail]=useState(""),[name,setName]=useState(""),[authenticated,setAuth]=useState(false),[emailVerified,setVerified]=useState(false),[error,setError]=useState("");
 const guard=useRef(false);
 async function run(decision:"accept"|"decline"){
  if(guard.current)return;guard.current=true;setError("");
  try{await submit({email,name,authenticated,emailVerified,decision});}catch(err){setError(err instanceof Error?err.message:"Unable to complete sample acceptance.");}
  finally{guard.current=false;}
 }
 return <TeamDialog title="Preview invitation acceptance" description="Simulate the invited user’s flow. This creates only sample workspace access. No sign-in, email verification, or access token is generated." close={close} restore={restore} busy={busy}>
  <Pairs items={{"Invited email":invite.email,Role:invite.role,Environments:envLabel(invite.access),Expires:stamp(invite.expires)}}/>
  <form className="form team-form" onSubmit={e=>{e.preventDefault();void run("accept");}}>
   <label>Sample display name<input maxLength={80} required value={name} onChange={e=>setName(e.target.value)}/></label>
   <label>Verified sample email<input type="email" autoComplete="off" required value={email} onChange={e=>{setEmail(e.target.value);setVerified(false);}}/></label>
   <label className="team-check"><input type="checkbox" checked={authenticated} onChange={e=>{setAuth(e.target.checked);if(!e.target.checked)setVerified(false);}}/> Simulate signed-in invitee</label>
   <label className="team-check"><input type="checkbox" disabled={!authenticated} checked={emailVerified} onChange={e=>setVerified(e.target.checked)}/> Simulate verified invitee email</label>
   {error&&<p role="alert" className="rl-invalid">{error}</p>}
   <div className="inline team-form-actions"><Dialog.Close className="secondary" disabled={busy}>Cancel</Dialog.Close>
    <button className="secondary" type="button" disabled={busy} onClick={()=>void run("decline")}>Decline sample invitation</button>
    <button className="primary" type="submit" disabled={busy}>Accept sample invitation</button></div>
  </form>
 </TeamDialog>;
}
export function MemberConfirm({person,mode,busy,close,restore,submit}:{person:Person;mode:ChangeMember["mode"];busy:boolean;close:()=>void;restore:()=>void;
 submit:(reason:string)=>Promise<void>}){
 const [reason,setReason]=useState(""),[error,setError]=useState("");const guard=useRef(false);
 const explanation=mode==="revoke"?"Keeps this member in the workspace as a Viewer. Removes Live access and extra permissions without expanding project access or changing shared API keys.":mode==="remove"?"Removing this member will revoke their access to this developer workspace. Historical activity and audit records will be retained.":
  mode==="suspend"?"Suspension blocks sample workspace access without deleting historical activity or shared resources.":
   "Restoring access revalidates the member’s role, projects and environments against your authority.";
 return <TeamDialog drawer={false} title={actionLabel(mode)+"?"} description={explanation} close={close} restore={restore} busy={busy}>
  <Pairs items={{Member:person.name,Email:person.email}}/>
  <form className="form team-form" onSubmit={async e=>{e.preventDefault();if(guard.current)return;guard.current=true;
   try{await submit(reason);}catch(err){setError(err instanceof Error?err.message:"Unable to change member access.");}finally{guard.current=false;}
  }}><label>Reason (optional)<textarea maxLength={500} value={reason} onChange={e=>setReason(e.target.value)}/></label>
   {error&&<p role="alert" className="rl-invalid">{error}</p>}
   <div className="inline team-form-actions"><Dialog.Close className="secondary" disabled={busy}>Cancel</Dialog.Close>
    <button className={mode==="remove"||mode==="revoke"?"primary team-destructive":"primary"} type="submit" disabled={busy}>{busy?"Applying…":actionLabel(mode)}</button></div>
  </form>
 </TeamDialog>;
}
export function InviteConfirm({invite,kind,busy,close,restore,submit}:{invite:Invite;kind:"resend"|"revoke";busy:boolean;close:()=>void;restore:()=>void;submit:()=>Promise<void>}){
 const [error,setError]=useState("");const guard=useRef(false);
 const title=kind==="resend"?"Resend invitation":"Revoke invitation";
 return <TeamDialog drawer={false} title={title+"?"} description={kind==="resend"?"Refresh the sample invitation expiry. No email is sent.":"The sample invitee will no longer be able to accept this invitation."}
  close={close} restore={restore} busy={busy}>
  <Pairs items={{Email:invite.email,Role:invite.role,Status:invite.status}}/>
  {error&&<p role="alert" className="rl-invalid">{error}</p>}
  <div className="inline team-form-actions"><Dialog.Close className="secondary" disabled={busy}>Cancel</Dialog.Close>
   <button type="button" className={kind==="revoke"?"primary team-destructive":"primary"} disabled={busy} onClick={async()=>{
    if(guard.current)return;guard.current=true;try{await submit();}catch(err){setError(err instanceof Error?err.message:"Unable to change invitation.");}finally{guard.current=false;}
   }}>{busy?"Applying…":title}</button></div>
 </TeamDialog>;
}
