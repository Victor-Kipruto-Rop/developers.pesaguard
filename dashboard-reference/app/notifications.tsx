"use client";

import * as Dialog from "@radix-ui/react-dialog";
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
type Notice = { id:number; tone:Tone; message:string };
const HISTORY_LIMIT=20;
type Point = { x:number; y:number };
const Context = createContext<{
  notify:(tone:Tone, message:string)=>void;
  register:(element:HTMLDivElement)=>()=>void;
  recent:Notice[];
  unread:number;
  openInbox:()=>void;
} | null>(null);

export function useNotification() {
  const value=useContext(Context);
  if(!value) throw Error("Notifications must be rendered within the dashboard provider.");
  return value.notify;
}

export function NotificationProvider({ children }:{children:ReactNode}) {
  const [feed,setFeed]=useState<{notice:Notice|null;recent:Notice[];seen:number}>({notice:null,recent:[],seen:0});
  const [targets,setTargets]=useState<HTMLDivElement[]>([]);
  const next=useRef(0);
  const notify=useCallback((tone:Tone,message:string)=>{
    const id=++next.current;
    const notice={id,tone,message};
    setFeed(current=>current.notice?.message===message && current.notice.tone===tone ? current : {
      ...current, notice, recent:[notice,...current.recent].slice(0,HISTORY_LIMIT),
    });
  },[]);
  const register=useCallback((element:HTMLDivElement)=>{
    setTargets(current=>[...current,element]);
    return ()=>setTargets(current=>current.filter(target=>target!==element));
  },[]);
  const openInbox=useCallback(()=>setFeed(current=>({...current,notice:null,seen:current.recent[0]?.id??current.seen})),[]);
  const toast=feed.notice && <Notification key={feed.notice.id} notice={feed.notice}
    close={()=>setFeed(current=>({...current,notice:null}))}/>;
  const target=targets.at(-1);
  const unread=feed.recent.filter(item=>item.id>feed.seen).length;
  return <Context.Provider value={{notify,register,recent:feed.recent,unread,openInbox}}>
    {children}
    {target && toast ? createPortal(toast,target) : toast}
  </Context.Provider>;
}

export function NotificationBell() {
  const feed=useContext(Context);
  if(!feed) throw Error("The notification bell needs the dashboard provider.");
  return <Dialog.Root onOpenChange={open=>{if(open)feed.openInbox();}}>
    <Dialog.Trigger className="icon-button notification-bell" type="button"
      aria-label={feed.unread ? `Notifications (${feed.unread} unread)` : "Notifications"} title="Notifications">
      <Bell size={19} aria-hidden="true"/>
      {!!feed.unread&&<span className="notification-count" aria-hidden="true">{feed.unread}</span>}
    </Dialog.Trigger>
    <Dialog.Portal>
      <Dialog.Overlay className="overlay notification-inbox-overlay"/>
      <Dialog.Content className="notification-inbox">
        <div className="card-head">
          <Dialog.Title>Notifications</Dialog.Title>
          <Dialog.Close type="button" className="icon-button notification-bell" aria-label="Close notifications"><X size={18} aria-hidden="true"/></Dialog.Close>
        </div>
        <Dialog.Description className="muted">Recent activity in this preview session.</Dialog.Description>
        {feed.recent.length?<ul className="notification-list">
          {feed.recent.map(item=>{
            const {Icon,label}=variants[item.tone];
            return <li key={item.id} className="notification-entry" data-tone={item.tone}>
              <Icon size={17} aria-hidden="true"/><div><strong>{label}</strong><span>{item.message}</span></div>
            </li>;
          })}
        </ul>:<p className="notification-empty">No notifications yet.</p>}
        <NotificationSlot/>
      </Dialog.Content>
    </Dialog.Portal>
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
