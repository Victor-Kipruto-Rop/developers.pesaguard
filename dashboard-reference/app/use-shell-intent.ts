"use client";
import {useEffect,useRef} from "react";
export const intentEvent="pesaguard-preview-intent";
// UI-only deep links may open or focus a preview form; they can never submit it.
export function useShellIntent(kind:"action"|"focus",ready:boolean,consume:(value:string)=>boolean){
 const handler=useRef(consume);handler.current=consume;
 useEffect(()=>{
  if(!ready)return;
  const read=()=>{
   const url=new URL(location.href),value=url.searchParams.get(kind);
   if(value&&value.length<=100&&handler.current(value)){
    url.searchParams.delete(kind);history.replaceState(history.state,"",url);
   }
  };
  read();window.addEventListener(intentEvent,read);window.addEventListener("popstate",read);
  return()=>{window.removeEventListener(intentEvent,read);window.removeEventListener("popstate",read);};
 },[kind,ready]);
}
