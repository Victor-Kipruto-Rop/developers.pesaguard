export const categories=["Payments","Accounting & ERP","Data & analytics","Notifications","Developer tools","Monitoring","Automation","Cloud & storage"] as const;
export type Category=typeof categories[number];
export type Provider={id:string;name:string;category:Category;summary:string;website:string;logo:string;availability:"Available"|"Coming soon"};
function item(id:string,name:string,category:number,summary:string,website:string):Provider{
 return {id,name,category:categories[category],summary,website:"https://"+website,logo:["paystack","quickbooks","azure-blob"].includes(id)?"":"/integrations/"+id+(id==="mpesa"||id==="pesapal"?".png":".svg"),availability:id==="mpesa"?"Available":"Coming soon"};
}
export const catalog=[
 item("mpesa","M-Pesa Daraja",0,"Receive supported M-Pesa C2B callbacks and reconcile recorded payments.","developer.safaricom.co.ke"),
 item("stripe","Stripe",0,"Explore payment events and card reconciliation.","stripe.com"),
 item("paystack","Paystack",0,"Explore payment and settlement reconciliation.","paystack.com"),
 item("flutterwave","Flutterwave",0,"Explore payment events and transaction records.","flutterwave.com"),
 item("pesapal","Pesapal",0,"Explore merchant transactions and settlements.","pesapal.com"),
 item("quickbooks","QuickBooks",1,"Explore posting reconciled records to accounting.","quickbooks.intuit.com"),
 item("xero","Xero",1,"Explore transaction matching in your accounting workflow.","xero.com"),
 item("odoo","Odoo",1,"Explore handing off reconciled records to ERP.","odoo.com"),
 item("sap","SAP",1,"Explore enterprise finance handoffs.","sap.com"),
 item("postgresql","PostgreSQL",2,"Explore exports to an authorized database.","postgresql.org"),
 item("bigquery","Google BigQuery",2,"Explore warehouse exports for reporting and analysis.","cloud.google.com/bigquery"),
 item("snowflake","Snowflake",2,"Explore exports for enterprise analytics.","snowflake.com"),
 item("powerbi","Microsoft Power BI",2,"Explore reconciliation and transaction reporting.","microsoft.com/power-platform/products/power-bi"),
 item("sheets","Google Sheets",2,"Explore sending selected reports to a spreadsheet.","workspace.google.com/products/sheets"),
 item("kafka","Apache Kafka",2,"Explore streaming authorized financial events.","kafka.apache.org"),
 item("slack","Slack",3,"Explore channel alerts for webhook failures and incidents.","slack.com"),
 item("teams","Microsoft Teams",3,"Explore sending operational notifications to teams.","microsoft.com/microsoft-teams/group-chat-software"),
 item("discord","Discord",3,"Explore routing developer alerts to channels.","discord.com"),
 item("resend","Resend",3,"Explore developer-managed notification email.","resend.com"),
 item("github","GitHub",4,"Explore repository workflows for integrations.","github.com"),
 item("gitlab","GitLab",4,"Explore development and deployment workflows.","about.gitlab.com"),
 item("postman","Postman",4,"Explore importing API collections for testing.","postman.com"),
 item("grafana","Grafana",5,"Explore dashboards for integration metrics.","grafana.com"),
 item("datadog","Datadog",5,"Explore API performance and integration health monitoring.","datadoghq.com"),
 item("sentry","Sentry",5,"Explore tracking integration errors.","sentry.io"),
 item("prometheus","Prometheus",5,"Explore scraping authorized integration metrics.","prometheus.io"),
 item("zapier","Zapier",6,"Explore actions triggered by integration events.","zapier.com"),
 item("make","Make",6,"Explore building automation around financial events.","make.com"),
 item("n8n","n8n",6,"Explore workflows powered by APIs and webhooks.","n8n.io"),
 item("s3","Amazon S3",7,"Explore exporting authorized reports to object storage.","aws.amazon.com/s3"),
 item("gcs","Google Cloud Storage",7,"Explore storing authorized reports and datasets.","cloud.google.com/storage"),
 item("azure-blob","Azure Blob Storage",7,"Explore exporting authorized files to Azure.","azure.microsoft.com/products/storage/blobs"),
 item("r2","Cloudflare R2",7,"Explore exporting authorized datasets to R2.","cloudflare.com/developer-platform/products/r2"),
] as const;
export const providerById=(id:string)=>catalog.find(p=>p.id===id);
export const c2b={
 capabilities:["C2B confirmation ingestion","C2B validation where Safaricom enables external validation","Reconcile recorded transactions to internal records"],
 auth:"Daraja Consumer Key and Consumer Secret (C2B only)",
 requirements:"Eligible PayBill or Buy Goods Till, an authorized organization, C2B credentials for the chosen environment, and registered HTTPS callbacks.",
 permissions:["Read authenticated C2B callback events for the authorized shortcode","Record accepted payments for the selected organization","No permission to initiate, authorize or move funds"],
 callbacks:{Confirmation:"https://callbacks.example.invalid/demo/c2b/confirmation",Validation:"https://callbacks.example.invalid/demo/c2b/validation"},
 docs:"https://www.pesaguard.co.ke/integrations/mpesa",
} as const;
