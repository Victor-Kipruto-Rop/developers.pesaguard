export type DemoEvent = {id:string; name:string; description:string; version:1};
export const sampleGroups:{name:string; description:string; events:DemoEvent[]}[] = [
  {name:"Sample items",description:"Changes to the illustrative records created in the playground.",events:[
    {id:"item.created",name:"Item created",description:"A sample item has been added.",version:1},
    {id:"item.updated",name:"Item updated",description:"A sample item's fields have been changed.",version:1},
    {id:"item.deleted",name:"Item deleted",description:"A sample item has been removed.",version:1},
  ]},
  {name:"Sample delivery",description:"A simulated delivery outcome.",events:[
    {id:"delivery.failed",name:"Delivery failed",description:"The mock receiver rejected an attempt.",version:1},
  ]},
];
export const demoEvents=sampleGroups.flatMap(group=>group.events);
export const demoEventIds=demoEvents.map(event=>event.id);

// Reference requirements only. These names are not supported by this preview
// and are never accepted by the mock subscription adapter.
export const unverifiedGroups = [
  {
    "name": "Transactions",
    "ids": [
      "transaction.created",
      "transaction.received",
      "transaction.validated",
      "transaction.normalized",
      "transaction.enriched",
      "transaction.processed",
      "transaction.completed",
      "transaction.failed",
      "transaction.rejected",
      "transaction.reconciled",
      "transaction.exception_created",
      "transaction.fraud_detected"
    ]
  },
  {
    "name": "Reconciliation",
    "ids": [
      "reconciliation.requested",
      "reconciliation.started",
      "reconciliation.completed",
      "reconciliation.failed",
      "reconciliation.exception",
      "reconciliation.exception.detected",
      "reconciliation.exception.resolved"
    ]
  },
  {
    "name": "Fraud and Risk",
    "ids": [
      "fraud.analysis.requested",
      "fraud.analysis.started",
      "fraud.analysis.completed",
      "fraud.anomaly.detected",
      "fraud.anomaly.reviewed",
      "fraud.decision_created"
    ]
  },
  {
    "name": "Expected Payments",
    "ids": [
      "expected_payment.created",
      "expected_payment.matched",
      "expected_payment.overdue",
      "expected_payment.partially_paid",
      "expected_payment.cancelled"
    ]
  },
  {
    "name": "Payments",
    "ids": [
      "payment.received",
      "payment.reversed",
      "payment.duplicate_detected"
    ]
  },
  {
    "name": "Notifications",
    "ids": [
      "notification.requested",
      "notification.sent",
      "notification.failed",
      "notification.retry",
      "notification.exhausted"
    ]
  },
  {
    "name": "Data Imports",
    "ids": [
      "batch.import.started",
      "batch.import.completed",
      "batch.import.failed",
      "batch.record.rejected"
    ]
  },
  {
    "name": "Developer Projects",
    "ids": [
      "developer.project.created",
      "developer.project.updated",
      "developer.project.deleted"
    ]
  },
  {
    "name": "API Credentials",
    "ids": [
      "developer.api_key.created",
      "developer.api_key.revoked"
    ]
  },
  {
    "name": "Webhook Lifecycle",
    "ids": [
      "developer.webhook.created",
      "developer.webhook.delivery.failed",
      "webhook.test"
    ]
  },
  {
    "name": "Sandbox",
    "ids": [
      "developer.sandbox.created",
      "developer.sandbox.expired"
    ]
  },
  {
    "name": "Organization and Security",
    "ids": [
      "developer.organization.member_added",
      "developer.access.denied"
    ]
  },
  {
    "name": "Integrations",
    "ids": [
      "integration.connected",
      "integration.disconnected",
      "integration.failed"
    ]
  },
  {
    "name": "Reports",
    "ids": [
      "report.generated",
      "report.failed"
    ]
  }
];
export function examplePayload(event:DemoEvent) {
  return {id:"evt_demo",type:event.id,version:event.version,data:{id:"sample_001"},sample:true};
}
