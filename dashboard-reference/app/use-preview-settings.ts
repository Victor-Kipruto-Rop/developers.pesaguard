"use client";
import {useEffect,useSyncExternalStore} from "react";
import {initialize,subscribe,snapshot,serverSnapshot} from "../lib/settings-preview";
export function usePreviewSettings(){
 useEffect(initialize,[]);
 return useSyncExternalStore(subscribe,snapshot,serverSnapshot);
}
