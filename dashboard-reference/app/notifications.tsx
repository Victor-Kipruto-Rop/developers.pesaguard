"use client";

import { CheckCircle2, CircleAlert, GripVertical, Info, TriangleAlert, X } from "lucide-react";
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
type Point = { x:number; y:number };
const Context = createContext<{
  notify:(tone:Tone, message:string)=>void;
  register:(element:HTMLDivElement)=>()=>void;
} | null>(null);

export function useNotification() {
  const value=useContext(Context);
  if(!value) throw Error("Notifications must be rendered within the dashboard provider.");
  return value.notify;
}

export function NotificationProvider({ children }:{children:ReactNode}) {
  const [notice,setNotice]=useState<Notice|null>(null);
  const [targets,setTargets]=useState<HTMLDivElement[]>([]);
  const next=useRef(0);
  const notify=useCallback((tone:Tone,message:string)=>{
    const id=++next.current;
    setNotice(current=>current?.message===message && current.tone===tone ? current : {id,tone,message});
  },[]);
  const register=useCallback((element:HTMLDivElement)=>{
    setTargets(current=>[...current,element]);
    return ()=>setTargets(current=>current.filter(target=>target!==element));
  },[]);
  const toast=notice && <Notification key={notice.id} notice={notice} close={()=>setNotice(null)}/>;
  const target=targets.at(-1);
  return <Context.Provider value={{notify,register}}>
    {children}
    {target && toast ? createPortal(toast,target) : toast}
  </Context.Provider>;
}

// Mount this inside a modal so its notification remains interactive and accessible
// while the dialog owns focus and blocks interaction with the rest of the page.
export function NotificationSlot() {
  const register=useContext(Context)?.register;
  const ref=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(ref.current && register) return register(ref.current);
  },[register]);
  return <div ref={ref}/>;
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
