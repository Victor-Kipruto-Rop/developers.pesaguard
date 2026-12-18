"use client";

import "./app-shell.css";
import * as Dialog from "@radix-ui/react-dialog";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import * as Tooltip from "@radix-ui/react-tooltip";
import { useQuery } from "@tanstack/react-query";
import { ArrowUpRight,BookOpen,ChartNoAxesCombined,Check,ChevronRight,ChevronsUpDown,CircleAlert,CircleHelp,Code2,CreditCard,Ellipsis,ExternalLink,FlaskConical,History,KeyRound,LayoutDashboard,Menu,Package,PanelLeftClose,PanelLeftOpen,Plug,Radio,Rocket,ScrollText,Search,Settings,Terminal,UsersRound,Webhook,X,Zap } from "lucide-react";
import Link from "next/link";
import {usePathname,useRouter,useSearchParams} from "next/navigation";
import {Suspense,useCallback,useEffect,useMemo,useRef,useState,type ReactNode} from "react";
import { activeEntry,GROUPS,lockReason,NAV,SIDEBAR_NAV,type Context,type Environment,type IconName } from "../lib/navigation";
import { mockApi,type Dashboard } from "../lib/mock-api";
import { activeProject,projectWrite,type Prefs,type Snapshot } from "../lib/settings-preview";
import { type Result,sectionNames } from "../lib/shell-search";
import { type Resource } from "../lib/resources";
import { usePreviewSettings } from "./use-preview-settings";
import { NotificationBell,NotificationSlot,useNotification } from "./notifications";
import { ResourceLink } from "./resource-link";
import { CommandPalette,rememberPage } from "./shell-palette";
import {intentEvent} from "./use-shell-intent";

const icons:Record<IconName,typeof LayoutDashboard>={
 home:LayoutDashboard,rocket:Rocket,key:KeyRound,webhook:Webhook,terminal:Terminal,box:Package,plug:Plug,list:ScrollText,pulse:Zap,chart:ChartNoAxesCombined,error:CircleAlert,
 book:BookOpen,code:Code2,spark:History,radio:Radio,users:UsersRound,card:CreditCard,settings:Settings
};
const ENV_KEY="developer-reference-environment",COLLAPSE_KEY="pesaguard.preview.sidebar.collapsed";
type Render={env:Environment;context:Context;data:Dashboard;prefs:Prefs;setEnvironment:(e:Environment)=>void;openGoLive:()=>void;pageKey:string};
type ModalName="workspace"|"go"|"shortcuts"|"sign-out"|null;
const help:[string,Resource][]=[["Documentation","documentation"],["Integration guides","quickstart"],["Contact developer support","support"],["Report an issue","troubleshooting"],["API status","status"]];

function Brand({compact,onNavigate}:{compact?:boolean;onNavigate?:()=>void}){
 return <Link href="/" aria-label="PesaGuard Developers Overview" className="sh-brand" onClick={onNavigate} title={compact?"PesaGuard Developers":undefined}>
 <img src="/developer-mark.png" alt="" width={28} height={28} className="sh-brand-mark"/><span className="sh-label"><strong>PesaGuard</strong><small>Developers</small></span></Link>;
}
function Hint({label,show,children}:{label:string;show:boolean;children:ReactNode}){
 return show?<Tooltip.Root><Tooltip.Trigger asChild>{children}</Tooltip.Trigger><Tooltip.Portal><Tooltip.Content className="tooltip" side="right" sideOffset={8}>{label}<Tooltip.Arrow/></Tooltip.Content></Tooltip.Portal></Tooltip.Root>:children;
}
function MainNav({context,progress,collapsed,onNavigate}:{context:Context;progress?:Dashboard;collapsed:boolean;onNavigate:()=>void}){
 const path=usePathname(),current=activeEntry(path)?.id;
 return <nav className="nav-scroll sh-nav" aria-label="Dashboard navigation">{GROUPS.map(group=><div className="sh-nav-group" key={group}><p className="section-label">{group}</p>
 {SIDEBAR_NAV.filter(e=>e.section===group).map(e=>{
  const Icon=icons[e.icon],reason=lockReason(e,context),selected=current===e.id;
  const badge=e.badge==="errors"&&progress?.openErrors?progress.openErrors:null;
  const visual=<><Icon size={18} strokeWidth={1.75} aria-hidden="true"/><span className="sh-label">{e.label}</span>{e.resource&&<ExternalLink size={13} className="resource-arrow sh-label" aria-hidden="true"/>}{!!badge&&<span className="sh-nav-badge sh-label" aria-hidden="true">{badge}</span>}</>;
  const cls="nav-item"+(selected?" selected":"")+(reason?" locked":"");
  return <Hint key={e.id} label={reason||e.label} show={collapsed||!!reason}>
   {reason?<button type="button" className={cls} aria-label={e.label} aria-disabled="true" aria-current={selected?"page":undefined}>{visual}</button>:
    e.resource?<ResourceLink resource={e.resource} aria-label={e.label} className={cls} onClick={onNavigate}>{visual}</ResourceLink>:
    <Link href={e.href} aria-label={e.label} className={cls} aria-current={selected?"page":undefined} onClick={onNavigate}>{visual}</Link>}
  </Hint>;
 })}</div>)}</nav>;
}
function MenuLinks({links}:{links:[string,Resource][]}){return <>{links.map(([label,resource])=><Dropdown.Item key={label} asChild><ResourceLink resource={resource}>{label}<ExternalLink size={13} aria-hidden="true"/></ResourceLink></Dropdown.Item>)}</>;}
function ProfileMenu({c,photo,compact,openModal,onNavigate}:{c:Context;photo:string;compact:boolean;openModal:(v:ModalName)=>void;onNavigate:()=>void}){
 const initials=c.name.trim().split(/\s+/).slice(0,2).map(x=>x[0]).join("").toUpperCase();
 return <Dropdown.Root><Dropdown.Trigger className="user sh-user" aria-label="Account menu" title={compact?"Account menu":undefined}>
 <span className="avatar">{photo?<img src={photo} alt=""/>:initials}</span><span className="sh-label"><strong>{c.name}</strong><small>{c.role}</small></span><ChevronsUpDown className="sh-label" size={15}/></Dropdown.Trigger>
 <Dropdown.Portal><Dropdown.Content className="sh-menu" side={compact?"right":"top"} sideOffset={7} align="start">
 <Dropdown.Label className="sh-menu-label">Account information <small>{c.name} · {c.role}</small></Dropdown.Label><Dropdown.Separator/>
 {(["profile","preferences","security","sessions"] as const).filter(()=>c.permissions.includes("manage")).map(id=><Dropdown.Item asChild key={id} onSelect={onNavigate}><Link href={"/settings/?section="+id}>{id==="sessions"?"Active sessions":id==="profile"?"My profile":sectionNames[id]}</Link></Dropdown.Item>)}
 <Dropdown.Separator/><Dropdown.Item onSelect={()=>openModal("workspace")}>Switch workspace</Dropdown.Item><Dropdown.Item onSelect={()=>openModal("sign-out")}>Sign out</Dropdown.Item>
 </Dropdown.Content></Dropdown.Portal></Dropdown.Root>;
}
function Sidebar({context,progress,demo,collapsed,toggle,close,openModal,onEnvironment,mobile=false}:{context:Context;progress?:Dashboard;demo:Snapshot;collapsed:boolean;toggle:()=>void;close:()=>void;openModal:(v:ModalName)=>void;onEnvironment:(e:Environment)=>void;mobile?:boolean}){
 const image=demo.general.avatar;
 return <div className={"sidebar-layout sh-sidebar"+(collapsed?" sh-collapsed":"")}>
 <div className="sh-sidebar-brand"><Brand compact={collapsed} onNavigate={close}/>{!mobile&&<button className="sh-icon sh-collapse" type="button" onClick={toggle} aria-label={collapsed?"Expand sidebar":"Collapse sidebar"} title={collapsed?"Expand sidebar":"Collapse sidebar"}>{collapsed?<PanelLeftOpen size={17}/>:<PanelLeftClose size={17}/>}</button>}</div>
 <button type="button" className="workspace sh-workspace" onClick={()=>openModal("workspace")} aria-label={`Select workspace. Current workspace: ${context.workspace}, ${context.project}`} title={collapsed?"Switch workspace or project":undefined}>
 <span className="workspace-logo">{image?<img src={image} alt=""/>:context.workspace.slice(0,1).toUpperCase()}</span><span className="workspace-text sh-label"><strong>{context.workspace}</strong><small>{context.project}</small></span><ChevronsUpDown size={15} className="sh-label"/></button>
 {collapsed?<Dropdown.Root><Dropdown.Trigger className="sh-env-icon" aria-label={"Environment: "+(context.environment==="test"?"Test mode":"Live preview")} title="Switch environment">{context.environment==="test"?<FlaskConical size={18}/>:<Radio size={18}/>}</Dropdown.Trigger>
 <Dropdown.Portal><Dropdown.Content className="sh-menu" side="right" align="start" sideOffset={8}><Dropdown.Label className="sh-menu-label">Environment</Dropdown.Label>
 <Dropdown.Item onSelect={()=>onEnvironment("test")}>Test mode {context.environment==="test"&&<Check size={15}/>}</Dropdown.Item><Dropdown.Item onSelect={()=>onEnvironment("live")}>Live mode {context.environment==="live"&&<Check size={15}/>}</Dropdown.Item></Dropdown.Content></Dropdown.Portal></Dropdown.Root>:
 <div className="environment sh-env" role="group" aria-label="Environment">
 <button type="button" aria-pressed={context.environment==="test"} onClick={()=>onEnvironment("test")}><FlaskConical size={14}/>Test mode</button>
 <button type="button" aria-pressed={context.environment==="live"} aria-label="Live mode" data-env="live" onClick={()=>onEnvironment("live")}><Radio size={14}/>Live mode</button></div>}
 <MainNav context={context} progress={progress} collapsed={collapsed} onNavigate={close}/>
 <div className="sh-bottom"><Dropdown.Root><Dropdown.Trigger className="nav-item sh-help" aria-label="Help & support" title={collapsed?"Help & support":undefined}><CircleHelp size={18}/><span className="sh-label">Help &amp; support</span><ChevronRight size={14} className="sh-label"/></Dropdown.Trigger>
 <Dropdown.Portal><Dropdown.Content className="sh-menu" side={collapsed?"right":"top"} sideOffset={7} align="start"><MenuLinks links={help}/><Dropdown.Separator/><Dropdown.Item onSelect={()=>openModal("shortcuts")}>Keyboard shortcuts</Dropdown.Item></Dropdown.Content></Dropdown.Portal></Dropdown.Root>
 <ProfileMenu c={context} compact={collapsed} photo={demo.profile.avatar} openModal={openModal} onNavigate={close}/></div></div>;
}
function Breadcrumbs({page}:{page:string}){
 const params=useSearchParams();
 const item=NAV.find(e=>e.id===page);
 const section=params.get("section")??"profile";
 const last=page==="settings"&&Object.hasOwn(sectionNames,section)?sectionNames[section as keyof typeof sectionNames]:null;
 return <nav className="sh-crumbs" aria-label="Breadcrumb"><Link href="/">Developers</Link><ChevronRight size={13}/>
 {item?.section&&item.section!=="Workspace"&&!last&&<><span>{item.section}</span><ChevronRight size={13}/></>}
 {last?<><Link href="/settings/">Settings</Link><ChevronRight size={13}/><strong aria-current="page">{last}</strong></>:<strong aria-current="page">{item?.label??"Overview"}</strong>}</nav>;
}
function Topbar({page,showSearch,showNavigation,showGo,eligible,live,shortcut}:{page:string;showSearch:()=>void;showNavigation:()=>void;showGo:()=>void;eligible:boolean;live:boolean;shortcut:string}){
 return <header className="topbar sh-top">
 <div className="sh-mobile-title"><button type="button" className="sh-icon" aria-label="Open navigation" onClick={showNavigation}><Menu size={21}/></button>
 <Link href="/" aria-label="PesaGuard Developers Overview"><img src="/developer-mark.png" alt="" width={24} height={24}/></Link><strong>{NAV.find(e=>e.id===page)?.label}</strong></div>
 <Suspense fallback={<span className="sh-crumbs">Developers</span>}><Breadcrumbs page={page}/></Suspense>
 <button className="sh-search" type="button" aria-label="Search anything" onClick={showSearch}><Search size={17}/><span>Search anything...</span>{shortcut&&<kbd>{shortcut}</kbd>}</button>
 <div className="top-actions sh-top-actions"><Tooltip.Root><Tooltip.Trigger asChild><span className="pill sh-sample" tabIndex={0}>Sample data</span></Tooltip.Trigger><Tooltip.Portal><Tooltip.Content className="tooltip" sideOffset={6}>Illustrative records, separate from a real Test integration.<Tooltip.Arrow/></Tooltip.Content></Tooltip.Portal></Tooltip.Root>
 <ResourceLink resource="documentation" className="docs-link sh-docs"><BookOpen size={15}/>Docs<ExternalLink size={12}/></ResourceLink>
 <NotificationBell/>
 {eligible&&(!live?<button type="button" className="primary sh-go" onClick={showGo}>Go live <ArrowUpRight size={14}/></button>:<span title="Read-only, not production access" className="pill sh-live">Live preview</span>)}
 <Dropdown.Root><Dropdown.Trigger className="sh-icon sh-overflow" aria-label="More actions"><Ellipsis size={20}/></Dropdown.Trigger>
 <Dropdown.Portal><Dropdown.Content className="sh-menu" align="end" sideOffset={7}><Dropdown.Label className="sh-menu-label">Sample data <small>Illustrative, not production activity.</small></Dropdown.Label>
 <MenuLinks links={[["Documentation","documentation"]]}/>{eligible&&<Dropdown.Item onSelect={showGo}>{live?"Live preview details":"Go live"}</Dropdown.Item>}</Dropdown.Content></Dropdown.Portal></Dropdown.Root></div></header>;
}
function ShellDialog({title,description,close,restore,children,compact=false}:{title:string;description:string;close:()=>void;restore:()=>void;children:ReactNode;compact?:boolean}){
 return <Dialog.Root open onOpenChange={v=>{if(!v)close();}}><Dialog.Portal><Dialog.Overlay className="overlay sh-overlay"/>
 <Dialog.Content className={"dialog sh-dialog"+(compact?" sh-dialog-compact":"")} onCloseAutoFocus={e=>{e.preventDefault();restore();}}>
 <div className="card-head"><Dialog.Title>{title}</Dialog.Title><Dialog.Close className="sh-icon" aria-label="Close dialog"><X size={18}/></Dialog.Close></div>
 <Dialog.Description className="muted">{description}</Dialog.Description>{children}<NotificationSlot/></Dialog.Content></Dialog.Portal></Dialog.Root>;
}
export function AppShell({page,children}:{page:string;children:(p:Render)=>ReactNode}){
 const [env,setEnv]=useState<Environment>("test"),[ready,setReady]=useState(false),[collapsed,setCollapsed]=useState(false),[drawer,setDrawer]=useState(false);
 const [searchOpen,setSearch]=useState(false),[modal,setModal]=useState<ModalName>(null),[workspaceSearch,setWorkspaceSearch]=useState(""),[mac,setMac]=useState(false);
 const settings=usePreviewSettings(),project=activeProject(settings),notify=useNotification(),router=useRouter(),path=usePathname();
 const focus=useRef<HTMLElement|null>(null),main=useRef<HTMLElement>(null);
 const rememberFocus=()=>{focus.current=document.activeElement instanceof HTMLElement?document.activeElement:null;};
 const restore=()=>{if(focus.current?.isConnected&&focus.current.offsetParent)focus.current.focus();else main.current?.focus();};
 useEffect(()=>{
  try{setCollapsed(localStorage.getItem(COLLAPSE_KEY)==="1");if(sessionStorage.getItem(ENV_KEY)==="live")setEnv("live");}catch{/* storage is optional */}
  setMac(/Mac|iPhone|iPad/i.test(navigator.platform));setReady(true);
 },[]);
 const base=useQuery({queryKey:["context",env],queryFn:()=>mockApi.context(env),enabled:ready});
 const context=useMemo(()=>base.data?{...base.data,workspace:settings.general.name,projectId:project.id,project:project.name,name:settings.profile.display}:undefined,
  [base.data,settings.general.name,project.id,project.name,settings.profile.display]);
 const entry=NAV.find(e=>e.id===page)!;
 const reason=context?lockReason(entry,context):"";
 const data=useQuery({queryKey:["dashboard",env,project.id],queryFn:()=>mockApi.dashboard(env,project.id),enabled:!!context&&!reason});
 const eligible=!!context&&context.status==="active"&&context.permissions.includes("manage")&&["Owner","Admin"].includes(context.role);
 const shortcut=settings.prefs.shortcuts?(mac?"⌘ K":"Ctrl K"):"";
 useEffect(()=>{if(context&&!reason)rememberPage(context,page);},[context,page,reason]);
 useEffect(()=>{setDrawer(false);setSearch(false);setModal(null);},[path]);
 const search=useCallback(()=>{rememberFocus();setSearch(true);},[]);
 useEffect(()=>{
  if(!settings.prefs.shortcuts)return;
  function onKey(e:KeyboardEvent){
   if(e.defaultPrevented||e.isComposing||drawer||modal||document.querySelector('[role="dialog"]'))return;
   if((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"||e.key==="/"&&!e.ctrlKey&&!e.metaKey&&!e.altKey&&!(e.target as HTMLElement)?.closest("input,textarea,select,[contenteditable=true]")){
    e.preventDefault();search();
   }
  }
  window.addEventListener("keydown",onKey);return()=>window.removeEventListener("keydown",onKey);
 },[settings.prefs.shortcuts,drawer,modal,search]);
 function openModal(m:ModalName){
  rememberFocus();setDrawer(false);setSearch(false);setWorkspaceSearch("");setModal(m);
 }
 function applyEnv(e:Environment){
  setDrawer(false);setModal(null);if(env===e)return;
  setEnv(e);try{sessionStorage.setItem(ENV_KEY,e);}catch{/* in-memory */}
  notify("info",e==="test"?"Test mode is active.":"Live mode is read-only in this preview.");
 }
 function changeEnv(e:Environment){
  if(e===env){setDrawer(false);return;}
  if(e==="live"){
   if(!eligible){notify("warning","This preview role cannot open the Live workflow.");return;}
   openModal("go");return;
  }
  applyEnv("test");
 }
 function toggle(){
  setCollapsed(c=>{try{localStorage.setItem(COLLAPSE_KEY,c?"0":"1");}catch{/* in-memory */}return !c;});
 }
 function chooseProject(id:string){
  if(!context||context.status!=="active"||!context.permissions.includes("read"))return;
  if(id===project.id){setModal(null);setSearch(false);return;}
  try{
   projectWrite({workspace:context.workspaceId,actor:context.actorId,write:context.permissions.includes("manage"),env},settings.rev,"select",{id});
   setModal(null);setSearch(false);setDrawer(false);
   const url=new URL(location.href);if(url.search&&page!=="settings"&&page!=="billing"){url.search="";history.replaceState(history.state,"",url);}
   notify("success","Sample project switched.");
  }catch(e){notify("error",e instanceof Error?e.message:"Couldn’t select this project.");}
 }
 function choose(r:Result){
  if(r.destination.type==="project"){chooseProject(r.destination.id);return;}
  if(r.destination.type==="page"){
   const u=new URL(r.destination.href,location.origin);
   setSearch(false);
   if(u.pathname===path){history.pushState(history.state,"",u.href);window.dispatchEvent(new Event(intentEvent));}
   else router.push(r.destination.href);
  }
 }
 const close=()=>setModal(null);
 const side=context?{context,progress:data.data,demo:settings,toggle,close:()=>setDrawer(false),openModal,onEnvironment:changeEnv}:null;
 return <Tooltip.Provider delayDuration={250}>
 <a href="#main" className="skip">Skip to content</a>
 <div className={"shell sh-shell"+(collapsed?" sh-shell-compact":"")+(settings.prefs.compact?" preview-compact":"")+(settings.prefs.motion?"":" preview-motion-off")}>
 <aside className="sidebar sh-desktop">{side?<Sidebar {...side} collapsed={collapsed}/>:<div className="sh-sidebar"><Brand/><p className="sh-muted" role="status">Loading workspace…</p></div>}</aside>
 <div className="main-column"><Topbar page={page} showSearch={search} showNavigation={()=>{rememberFocus();setDrawer(true);}} showGo={()=>openModal("go")} eligible={eligible} live={env==="live"} shortcut={shortcut}/>
 <main id="main" className="content" ref={main} tabIndex={-1}>
 {base.isError?<p className="state" role="alert">Workspace unavailable. <button className="text-link" onClick={()=>void base.refetch()}>Retry</button></p>:
 !context?<div className="loading" role="status" aria-label="Loading workspace"><i/><i/><i/></div>:
 reason?<section className="panel"><h1>{entry.label}</h1><p className="state" role="alert">{reason}</p></section>:
 data.isError?<p className="state" role="alert">Sample dashboard unavailable. <button className="text-link" onClick={()=>void data.refetch()}>Retry</button></p>:
 !data.data?<div className="loading" role="status" aria-label="Loading dashboard"><i/><i/><i/></div>:
 children({env,context,data:data.data,prefs:settings.prefs,setEnvironment:changeEnv,openGoLive:()=>openModal("go"),pageKey:["team","settings","billing"].includes(page)?page:`${page}:${env}:${project.id}`})}</main></div></div>
 <Dialog.Root open={drawer} onOpenChange={setDrawer}><Dialog.Portal><Dialog.Overlay className="overlay sh-overlay"/><Dialog.Content className="mobile-drawer sh-mobile-drawer" onCloseAutoFocus={e=>{e.preventDefault();if(!modal)restore();}}>
 <Dialog.Title className="sr-only">Workspace navigation</Dialog.Title><Dialog.Description className="sr-only">Navigate the developer dashboard, projects and environments.</Dialog.Description>
 <Dialog.Close className="sh-icon mobile-close" aria-label="Close navigation"><X size={19}/></Dialog.Close>
 {side?<Sidebar {...side} mobile collapsed={false}/>:<p className="sh-muted" role="status">Loading workspace…</p>}</Dialog.Content></Dialog.Portal></Dialog.Root>
 <CommandPalette open={searchOpen} setOpen={setSearch} context={context} projects={settings.projects} choose={choose} restore={restore} shortcut={shortcut}/>
 {modal==="workspace"&&<ShellDialog title="Switch workspace" description="Choose a project in your sample workspace. Additional workspaces are not connected in the preview." close={close} restore={restore}>
 <label className="sh-selector-search"><Search size={16}/><input type="search" aria-label="Search workspaces and projects" placeholder="Search workspaces and projects" value={workspaceSearch} onChange={e=>setWorkspaceSearch(e.target.value)}/></label>
 <div className="sh-project-list"><p className="sh-menu-label">Current workspace</p>
 <button type="button" className="sh-project" onClick={close}>{context?.workspace??"Sample workspace"}<Check size={16}/></button>
 <p className="sh-menu-label">Projects</p>
 {settings.projects.filter(p=>p.status==="Active"&&(!workspaceSearch.trim()||(p.name+" "+settings.general.name).toLowerCase().includes(workspaceSearch.trim().toLowerCase()))).map(p=><button className="sh-project" key={p.id} type="button" onClick={()=>chooseProject(p.id)}>{p.name}{p.id===project.id&&<Check aria-label="Current project" size={16}/>}</button>)}
 {!settings.projects.some(p=>p.status==="Active"&&(p.name+" "+settings.general.name).toLowerCase().includes(workspaceSearch.trim().toLowerCase()))&&<p className="sh-muted" role="status">No matching projects.</p>}</div>
 {context?.permissions.includes("manage")&&<div className="sh-modal-actions"><Link className="secondary" href="/settings/?section=projects" onClick={close}>Manage projects</Link>
 {env==="test"&&<Link className="secondary" href="/settings/?section=projects&action=create" onClick={close}>Create project</Link>}
 <Link className="secondary" href="/settings/?section=general" onClick={close}>Workspace settings</Link></div>}</ShellDialog>}
 {modal==="go"&&<ShellDialog title="Go live" description="Production activation has not started in this preview." close={close} restore={restore} compact>
 <div className="sh-notice"><Radio size={17}/><span><strong>Live access is not connected.</strong> This local dashboard cannot submit verification, grant access, or use a live key.</span></div>
 <div className="sh-modal-actions">{eligible&&<button type="button" className="primary" onClick={()=>applyEnv("live")}>View Live mode</button>}
 <ResourceLink className="secondary" resource="security">Verification guidance <ExternalLink size={13}/></ResourceLink></div></ShellDialog>}
 {modal==="shortcuts"&&<ShellDialog title="Keyboard shortcuts" description="Navigate the dashboard with your keyboard." close={close} restore={restore} compact>
 <ul className="sh-shortcuts"><li><span>Open global search</span><kbd>{shortcut||"Disabled in Settings"}</kbd></li><li><span>Move through search results</span><kbd>↑ ↓</kbd></li><li><span>Open selected result</span><kbd>Enter</kbd></li><li><span>Close a menu or dialog</span><kbd>Esc</kbd></li></ul>
 <Link href="/settings/?section=preferences" className="secondary" onClick={close}>Open preferences</Link></ShellDialog>}
 {modal==="sign-out"&&<ShellDialog title="Sign out" description="No authenticated account is connected to this local preview. There is no live session to sign out of." close={close} restore={restore} compact><button type="button" className="secondary" onClick={close}>Return to dashboard</button></ShellDialog>}
 </Tooltip.Provider>;
}
