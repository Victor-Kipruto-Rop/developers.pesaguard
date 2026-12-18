import { formatDate,money,plans,type Invoice } from "./billing";

function pdfText(text:string){
 return text.normalize("NFKD").replace(/[^\x20-\x7e]/g," ").replace(/[\\()]/g,"\\$&");
}
export function invoicePdf(i:Invoice,receipt=false){
 if(receipt&&i.status!=="Paid")throw Error("A receipt is available only for a paid sample invoice.");
 const lines=[
  "PesaGuard Developers | "+(receipt?"Sample receipt":"Sample invoice"),
  "DEMONSTRATION ONLY - NOT A TAX INVOICE OR PROOF OF PAYMENT","",
  i.id+" | "+i.status,"Billed to: "+i.billTo.business,"Billing address: "+i.billTo.address,
  "Issued: "+formatDate(i.issued)+" | Due: "+formatDate(i.due),
  "Billing period: "+formatDate(i.start)+" to "+formatDate(i.end),"",
  plans[i.plan].name+" | "+i.description,"Subtotal: "+money(i.subtotal),"Discount: "+money(i.discount),
  "Unused time credit: "+money(i.credit),"Tax: not calculated in demo","Total: "+money(i.total),
  "Amount paid: "+money(i.paid),"Refunded: "+money(i.refunded),"Method: "+(i.method??"Not recorded"),
  "Payment reference: "+(i.ref??"Not recorded")
 ].flatMap(l=>l.match(/.{1,85}/g)??[""]);
 const stream="BT\n/F1 11 Tf\n15 TL\n50 775 Td\n"+lines.map((l,n)=>(n?"T* ":"")+"("+pdfText(l)+") Tj").join("\n")+"\nET\n";
 const nodes=["<< /Type /Catalog /Pages 2 0 R >>","<< /Type /Pages /Count 1 /Kids [3 0 R] >>",
  "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
  "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>","<< /Length "+stream.length+" >>\nstream\n"+stream+"endstream"];
 let result="%PDF-1.4\n";const offsets=[0];
 nodes.forEach((node,n)=>{offsets.push(result.length);result+=(n+1)+" 0 obj\n"+node+"\nendobj\n";});
 const xref=result.length;
 return result+"xref\n0 6\n0000000000 65535 f \n"+offsets.slice(1).map(v=>String(v).padStart(10,"0")+" 00000 n \n").join("")+
 "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n"+xref+"\n%%EOF\n";
}
export function invoiceCsv(rows:Invoice[]){
 const cell=(v:string)=>'"'+(/^[=+@\-\t\r\n]/.test(v)?"'":"")+v.replaceAll('"','""')+'"';
 return [["Sample invoice","Plan","Issued UTC","Due UTC","Status","Currency","Total minor units","Paid minor units","Refunded minor units","Method"],
 ...rows.map(i=>[i.id,plans[i.plan].name,i.issued,i.due,i.status,"KES",i.total,i.paid,i.refunded,i.method??""])].map(r=>r.map(v=>cell(String(v))).join(",")).join("\r\n");
}
export function downloadBillingFile(raw:string,type:string,name:string){
 const url=URL.createObjectURL(new Blob([raw],{type})),a=document.createElement("a");
 a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),5000);
}
