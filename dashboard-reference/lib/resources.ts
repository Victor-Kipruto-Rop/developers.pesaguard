// Public destinations only. Test and Live intentionally use the same verified official sites.
const docsOrigin = "https://docs.pesaguard.co.ke";
const docs = (path: `/${string}`) => docsOrigin + path;

export const resources = {
 documentation: docs("/"),
 apiReference: docs("/api-reference/"),
 changelog: docs("/changelog/"),
 status: "https://status.pesaguard.co.ke/",
 quickstart: docs("/getting-started/quickstart"),
 authentication: docs("/api/authentication"),
 rateLimits: docs("/api/rate-limits"),
 sdks: docs("/sdks/"),
 webhooks: docs("/webhooks/"),
 eventCatalog: docs("/webhooks/event-catalog"),
 security: docs("/security/"),
 errors: docs("/errors/"),
 troubleshooting: docs("/support/troubleshooting"),
 support: docs("/support/"),
} as const;

export type Resource = keyof typeof resources;
const allowlist = new Set<string>(Object.values(resources));
export const isResourceUrl = (href:string) => allowlist.has(href);
export const resourceAnchorProps = {
 target:"_blank", rel:"noopener noreferrer", "aria-description":"Opens in a new tab",
} as const;

export function errorResource(status:number):Resource {
 if(status===401)return "authentication";
 if(status===403)return "security";
 if(status===429)return "rateLimits";
 if(status===500||status===503)return "status";
 return "errors";
}
