import Link from "next/link";
import type { ComponentPropsWithoutRef } from "react";
import { isResourceUrl, resourceAnchorProps, resources, type Resource } from "../lib/resources";

type LinkProps = Omit<ComponentPropsWithoutRef<"a">,"href"|"target"|"rel">;
export function ResourceLink({resource,...props}:LinkProps & {resource:Resource}){
 return <a {...props} {...resourceAnchorProps} href={resources[resource]}/>;
}
// Lists may contain both verified public resources and genuine preview tools.
export function PortalLink({href,...props}:LinkProps & {href:string}){
 if(isResourceUrl(href))return <a {...props} {...resourceAnchorProps} href={href}/>;
 if(href.startsWith("/")&&!href.startsWith("//")&&!href.includes("\\"))return <Link {...props} href={href}/>;
 return null;
}
