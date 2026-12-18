import { notFound } from "next/navigation";
import { DashboardApp } from "../dashboard";
import { LOCAL_NAV } from "../../lib/navigation";
export const dynamicParams = false;
export function generateStaticParams() { return LOCAL_NAV.filter(x=>x.id!=="home").map(x=>({page:x.id})); }
export default async function Page({params}:{params:Promise<{page:string}>}) {
 const {page}=await params; if(!LOCAL_NAV.some(x=>x.id===page&&x.id!=="home"))notFound();
 return <DashboardApp page={page} />;
}
