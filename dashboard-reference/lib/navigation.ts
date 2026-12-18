import { resources, type Resource } from "./resources";

export type Environment = "test" | "live";
export type Permission = "read" | "manage" | "billing";
export type Section = "" | "Build" | "Monitor" | "Resources" | "Account";
export type IconName = "home" | "rocket" | "key" | "webhook" | "terminal" | "box" | "list" | "pulse" | "chart" | "error" | "book" | "code" | "spark" | "radio" | "users" | "card" | "settings";
type Entry = { id: string; label: string; href: string; icon: IconName; section: Section; permission: Permission; environments: readonly Environment[]; requiresActive: boolean; badge?: "setup" | "errors"; resource?: Resource };
const both = ["test", "live"] as const;
const row = (id: string, label: string, icon: IconName, section: Section, permission: Permission = "read", requiresActive = true, badge?: Entry["badge"], environments: readonly Environment[] = both): Entry =>
  ({ id, label, href: id === "home" ? "/" : `/${id}/`, icon, section, permission, requiresActive, badge, environments });
const external = (id:string,label:string,icon:IconName,resource:Resource):Entry => ({ id,label,icon,resource,href:resources[resource],section:"Resources",permission:"read",environments:both,requiresActive:false });
export const NAV = [
  row("home","Home","home","", "read", false),
  row("getting-started","Getting started","rocket","", "read", false, "setup"),
  row("api-keys","API keys","key","Build","manage"), row("webhooks","Webhooks","webhook","Build","manage"),
  row("playground","API playground","terminal","Build","manage"),
  row("sdks","SDKs & libraries","box","Build","read",false),
  row("logs","Request logs","list","Monitor"), row("events","Events","pulse","Monitor"),
  row("usage","Usage","chart","Monitor"), row("errors","Errors","error","Monitor","read",true,"errors"),
  external("docs","Documentation","book","documentation"), external("reference","API reference","code","apiReference"),
  external("changelog","Changelog","spark","changelog"), external("status","API status","radio","status"),
  row("team","Team members","users","Account","manage"), row("billing","Billing","card","Account","billing"),
  row("settings","Settings","settings","Account","manage"),
] as const;
export const LOCAL_NAV = NAV.filter(entry=>!entry.resource);
export const GROUPS: Section[] = ["", "Build", "Monitor", "Resources", "Account"];
export type Context = { workspaceId:string; actorId:string; projectId:string; workspace:string; project:string; name:string; role:string; permissions:Permission[]; status:"active"|"inactive"; environment:Environment };
export const activeEntry = (pathname:string) => [...LOCAL_NAV].sort((a,b)=>b.href.length-a.href.length).find(e=>e.href==="/" ? pathname==="/" : (pathname+"/").startsWith(e.href));
export function lockReason(e: Entry, context: Context) {
  if (!context.permissions.includes(e.permission)) return "Your role does not have access to this page.";
  if (e.requiresActive && context.status !== "active") return "This workspace is not active.";
  if (!e.environments.includes(context.environment)) return "Switch to Test mode to use the simulator.";
  return "";
}
