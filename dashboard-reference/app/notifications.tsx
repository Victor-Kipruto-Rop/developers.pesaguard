"use client";

import * as Dialog from "@radix-ui/react-dialog";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bell, CheckCircle2, CircleAlert, GripVertical, Info, TriangleAlert, X } from "lucide-react";
import { createContext, useCallback, useContext, useEffect, useRef, useState,
  type KeyboardEvent, type PointerEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";

const variants = {
  success: { label:"Success", Icon:CheckCircle2 },
  error: { label:"Error", Icon:CircleAlert },
  warning: { label:"Warning", Icon:TriangleAlert },
  info: { label:"Information", Icon:Info },
};
type Tone = keyof typeof variants;
type Notice = { id:number; tone:Tone; message:string;at:number;read:boolean;route:string;category:string };
const categories:Record<string,string>={"/api-keys/":"API credentials","/webhooks/":"Webhooks","/errors/":"Integration errors","/usage/":"Usage limits","/team/":"Team activity","/settings/":"Account and security","/billing/":"Billing"};
function relative(at:number){
 const seconds=Math.max(0,Math.floor((Date.now()-at)/1000));
 if(seconds<60)return "Just now";
 const mins=Math.floor(seconds/60);
 return mins<60?mins+" min ago":Math.floor(mins/60)+" hr ago";
}
const HISTORY_LIMIT=20;
type Point = { x:number; y:number };
const Context = createContext<{
  notify:(tone:Tone, message:string)=>void;
  register:(element:HTMLDivElement)=>()=>void;
  recent:Notice[];
  unread:number;
  openInbox:()=>void;
  mark:(id:number,read:boolean)=>void;
  markAll:()=>void;
} | null>(null);

export function useNotification() {
  const value=useContext(Context);
  if(!value) throw Error("Notifications must be rendered within the dashboard provider.");
  return value.notify;
}

export function NotificationProvider({ children }:{children:ReactNode}) {
  const [feed,setFeed]=useState<{notice:Notice|null;recent:Notice[]}>({notice:null,recent:[]});
  const [targets,setTargets]=useState<HTMLDivElement[]>([]);
  const next=useRef(0), routeRef=useRef("");
  const path=usePathname();routeRef.current=path.endsWith("/")?path:path+"/";
  const notify=useCallback((tone:Tone,message:string)=>{
    const id=++next.current;
    const route=routeRef.current,category=categories[route]??"Platform activity";
    const notice={id,tone,message,at:Date.now(),read:false,route:categories[route]?route:"",category};
    setFeed(current=>current.notice?.message===message && current.notice.tone===tone ? current : {
      ...current, notice, recent:[notice,...current.recent].slice(0,HISTORY_LIMIT),
    });
  },[]);
  const register=useCallback((element:HTMLDivElement)=>{
    setTargets(current=>[...current,element]);
    return ()=>setTargets(current=>current.filter(target=>target!==element));
  },[]);
  const openInbox=useCallback(()=>setFeed(current=>({...current,notice:null})),[]);
  const mark=useCallback((id:number,read:boolean)=>setFeed(current=>({...current,recent:current.recent.map(item=>item.id===id?{...item,read}:item)})),[]);
  const markAll=useCallback(()=>setFeed(current=>({...current,recent:current.recent.map(item=>({...item,read:true}))})),[]);
  const toast=feed.notice && <Notification key={feed.notice.id} notice={feed.notice}
    close={()=>setFeed(current=>({...current,notice:null}))}/>;
  const target=targets.at(-1);
  const unread=feed.recent.filter(item=>!item.read).length;
  return <Context.Provider value={{notify,register,recent:feed.recent,unread,openInbox,mark,markAll}}>
    {children}
    {target && toast ? createPortal(toast,target) : toast}
  </Context.Provider>;
}

export function NotificationBell() {
 const feed=useContext(Context);
 const [open,setOpen]=useState(false),[tab,setTab]=useState<"all"|"unread">("all");
 if(!feed)throw Error("The notification bell needs the dashboard provider.");
 const rows=feed.recent.filter(item=>tab==="all"||!item.read);
 return <Dialog.Root open={open} onOpenChange={v=>{setOpen(v);if(v){feed.openInbox();setTab("all");}}}>
  <Dialog.Trigger className="icon-button notification-bell" type="button" aria-label={feed.unread?`Notifications (${feed.unread} unread)`:"Notifications"} title="Notifications">
   <Bell size={19} aria-hidden="true"/>{!!feed.unread&&<span className="notification-count" aria-hidden="true">{feed.unread}</span>}
  </Dialog.Trigger>
  <Dialog.Portal><Dialog.Overlay className="overlay notification-inbox-overlay"/><Dialog.Content className="notification-inbox sh-inbox">
   <div className="card-head"><Dialog.Title>Notifications</Dialog.Title><Dialog.Close type="button" className="sh-icon" aria-label="Close notifications"><X size={18}/></Dialog.Close></div>
   <Dialog.Description className="muted">Sample dashboard activity · {feed.unread} unread</Dialog.Description>
   <div className="sh-inbox-toolbar">
    <div role="group" aria-label="Notification filter"><button aria-pressed={tab==="all"} onClick={()=>setTab("all")}>All</button><button aria-pressed={tab==="unread"} onClick={()=>setTab("unread")}>Unread</button></div>
    <button className="text-link" disabled={!feed.unread} onClick={feed.markAll}>Mark all as read</button>
   </div>
   {rows.length?<ul className="notification-list">{rows.map(item=>{
    const {Icon,label}=variants[item.tone];
    const message=/\b(?:bearer\s|demo_(?:sk|pk)_|sk_(?:test|live)_|whsec_(?!demo_…))/i.test(item.message)?"Sensitive details removed.":item.message;
    return <li key={item.id} className="notification-entry" data-tone={item.tone} data-unread={!item.read}>
     <Icon size={17} aria-hidden="true"/><div>
      <div className="sh-inbox-meta"><strong>{item.category}</strong><small>{relative(item.at)}</small>{!item.read&&<span className="sh-unread-dot" aria-label="Unread"/>}</div>
      <span>{message}</span><small className="muted">{label} · {item.read?"Read":"Unread"}</small>
      <div className="sh-inbox-actions">{item.route&&<Link className="text-link" href={item.route} onClick={()=>{feed.mark(item.id,true);setOpen(false);}}>Open section</Link>}
       <button className="text-link" type="button" aria-label={"Mark as "+(item.read?"unread":"read")+": "+message} onClick={()=>feed.mark(item.id,!item.read)}>{item.read?"Mark unread":"Mark read"}</button></div>
     </div></li>;
   })}</ul>:<p className="notification-empty">{tab==="all"?"No notifications yet.":"You’re all caught up."}</p>}
   <footer className="sh-inbox-footer"><Link className="text-link" href="/settings/?section=notifications" onClick={()=>setOpen(false)}>Notification settings</Link></footer>
   <NotificationSlot/></Dialog.Content></Dialog.Portal>
 </Dialog.Root>;
}

// Mount this inside a modal so its notification remains interactive and accessible
// while the dialog owns focus and blocks interaction with the rest of the page.
export function NotificationSlot() {
  const register=useContext(Context)?.register;
  const ref=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(ref.current && register) return register(ref.current);
  },[register]);
  return <div ref={ref} className="notification-slot"/>;
}

function Notification({ notice, close }:{notice:Notice;close:()=>void}) {
  const card=useRef<HTMLElement>(null);
  const drag=useRef<{ id:number; dx:number; dy:number }|null>(null);
  const [position,setPosition]=useState<Point|null>(null);
  const {label,Icon}=variants[notice.tone];

  const constrain=useCallback((x:number,y:number):Point=>{
    const rect=card.current?.getBoundingClientRect();
    const edge=12;
    return {
      x:Math.max(edge,Math.min(x,window.innerWidth-(rect?.width??0)-edge)),
      y:Math.max(edge,Math.min(y,window.innerHeight-(rect?.height??0)-edge)),
    };
  },[]);
  useEffect(()=>{
    const onResize=()=>setPosition(previous=>previous ? constrain(previous.x,previous.y) : null);
    window.addEventListener("resize",onResize);
    return ()=>window.removeEventListener("resize",onResize);
  },[constrain]);

  function start(event:PointerEvent<HTMLButtonElement>) {
    if(event.button!==0 || !event.isPrimary || !card.current) return;
    const rect=card.current.getBoundingClientRect();
    drag.current={id:event.pointerId,dx:event.clientX-rect.left,dy:event.clientY-rect.top};
    event.currentTarget.setPointerCapture(event.pointerId);
  }
  function move(event:PointerEvent<HTMLButtonElement>) {
    if(drag.current?.id!==event.pointerId) return;
    setPosition(constrain(event.clientX-drag.current.dx,event.clientY-drag.current.dy));
  }
  function stop(event:PointerEvent<HTMLButtonElement>) {
    if(drag.current?.id===event.pointerId) drag.current=null;
  }
  function moveWithKeys(event:KeyboardEvent<HTMLButtonElement>) {
    const step=event.shiftKey ? 32 : 12;
    if(event.key==="Home"){event.preventDefault();setPosition(null);return;}
    const offsets:Record<string,Point>={ArrowLeft:{x:-step,y:0},ArrowRight:{x:step,y:0},ArrowUp:{x:0,y:-step},ArrowDown:{x:0,y:step}};
    const delta=offsets[event.key];
    const rect=card.current?.getBoundingClientRect();
    if(!delta||!rect) return;
    event.preventDefault();
    setPosition(constrain(rect.left+delta.x,rect.top+delta.y));
  }

  return <aside ref={card} className="dashboard-toast" aria-label={`${label} notification`}
    data-tone={notice.tone} style={position ? {left:position.x,top:position.y,right:"auto"} : undefined}>
    <Icon className="toast-symbol" aria-hidden="true" size={20}/>
    <div className="toast-message" role={notice.tone==="error" ? "alert" : "status"} aria-atomic="true">
      <strong>{label}</strong><span>{notice.message}</span>
    </div>
    <button type="button" className="toast-handle" aria-label="Move notification" title="Drag or use the arrow keys. Home resets the position."
      onPointerDown={start} onPointerMove={move} onPointerUp={stop} onPointerCancel={stop} onLostPointerCapture={stop}
      onKeyDown={moveWithKeys}><GripVertical aria-hidden="true" size={17}/></button>
    <button type="button" aria-label="Dismiss notification" title="Dismiss notification" onClick={close}><X aria-hidden="true" size={17}/></button>
  </aside>;
}
