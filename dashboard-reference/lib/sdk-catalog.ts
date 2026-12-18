import type { Environment } from "./navigation";

export const brands = {
  python:"Python", nodejs:"Node.js", typescript:"TypeScript", php:"PHP", java:"Java", go:"Go",
  dotnet:".NET", csharp:"C#", github:"GitHub", postman:"Postman", openapi:"OpenAPI Initiative",
  npm:"npm", composer:"Composer", maven:"Apache Maven", nuget:"NuGet",
} as const;
export type Brand = keyof typeof brands;
export type Sdk = {
  id:string; slug:string; name:string; logo:Brand; languages:Brand[]; manager?:Brand; managerName:string;
  classification:"Official SDK"|"Community"; packageName:string; version:string; description:string;
  install:string; runtimes:string; docs:string; repository?:string; availability:"Illustrative";
  release:{version:string;notes:string};
};

const rows:Omit<Sdk,"availability"|"docs"|"release"|"slug">[]=[
  {id:"python",name:"Python",logo:"python",languages:["python"],managerName:"pip",classification:"Official SDK",packageName:"pesaguard",version:"v1.2.0",description:"Build payment and reconciliation integrations with Python.",install:"pip install pesaguard",runtimes:"Python 3.10+ (sample target)"},
  {id:"node",name:"Node.js / TypeScript",logo:"nodejs",languages:["nodejs","typescript"],manager:"npm",managerName:"npm",classification:"Official SDK",packageName:"@pesaguard/sdk",version:"v1.1.0",description:"Integrate PesaGuard into JavaScript and TypeScript applications.",install:"npm install @pesaguard/sdk",runtimes:"Node.js 22+ (sample target)"},
  {id:"php",name:"PHP",logo:"php",languages:["php"],manager:"composer",managerName:"Composer",classification:"Official SDK",packageName:"pesaguard/pesaguard-php",version:"v1.0.0",description:"Build financial integrations with PHP and Laravel.",install:"composer require pesaguard/pesaguard-php",runtimes:"PHP 8.2+ (sample target)"},
  {id:"java",name:"Java",logo:"java",languages:["java"],manager:"maven",managerName:"Maven",classification:"Community",packageName:"ke.co.pesaguard:pesaguard-java",version:"v0.9.0",description:"Integrate with Java and Spring Boot applications.",install:"<dependency>\n  <groupId>ke.co.pesaguard</groupId>\n  <artifactId>pesaguard-java</artifactId>\n  <version>0.9.0</version>\n</dependency>",runtimes:"Java 17+ (sample target)"},
  {id:"go",name:"Go",logo:"go",languages:["go"],managerName:"Go modules",classification:"Community",packageName:"github.com/pesaguard/pesaguard-go",version:"v0.8.0",description:"Build lightweight integrations in Go.",install:"go get github.com/pesaguard/pesaguard-go",runtimes:"Go 1.22+ (sample target)"},
  {id:"dotnet",name:".NET / C#",logo:"dotnet",languages:["dotnet","csharp"],manager:"nuget",managerName:"NuGet",classification:"Community",packageName:"PesaGuard",version:"v0.7.0",description:"Connect .NET applications to PesaGuard.",install:"dotnet add package PesaGuard",runtimes:".NET 8+ (sample target)"},
];
export const sdks:Sdk[]=rows.map(row=>({...row,slug:row.id,docs:"/docs/",availability:"Illustrative",
  release:{version:row.version,notes:"Illustrative release record for the preview. No public release has been verified."}}));

export const languages=[
  {id:"python",name:"Python",file:"quickstart.py",logo:"python"},
  {id:"node",name:"Node.js",file:"quickstart.mjs",logo:"nodejs"},
  {id:"typescript",name:"TypeScript",file:"quickstart.ts",logo:"typescript"},
  {id:"php",name:"PHP",file:"quickstart.php",logo:"php"},
  {id:"java",name:"Java",file:"Quickstart.java",logo:"java"},
  {id:"go",name:"Go",file:"main.go",logo:"go"},
  {id:"dotnet",name:".NET",file:"Program.cs",logo:"dotnet"},
  {id:"curl",name:"cURL",file:"quickstart.sh"},
] as const;
export type Language=typeof languages[number]["id"];

export function codeExample(language:Language,env:Environment,route="/api/v1/transactions?limit=10") {
  const environment=env==="test"?"sandbox":"live-demo";
  const url=`https://api.example.invalid${route}`;
  const token=env==="test"?"sk_test_your_api_key":"sk_live_demo_only";
  if(language==="python"&&route.includes("transactions"))return `from pesaguard import PesaGuard

client = PesaGuard(
    api_key="${token}",
    environment="${environment}"
)

transactions = client.transactions.list(
    limit=10
)

print(transactions)`;
  if(language==="python")return `import requests

result = requests.get(
    "${url}",
    headers={"Authorization": "Bearer ${token}"},
    timeout=10
)
print(result.json())`;
  if(language==="node"||language==="typescript")return `${language==="typescript"?"type ApiResponse = { data: unknown[] };\n\n":""}const response = await fetch(
  "${url}",
  { headers: { Authorization: "Bearer ${token}" } }
);
if (!response.ok) throw new Error(String(response.status));
const result${language==="typescript"?": ApiResponse":""} = await response.json();
console.log(result);`;
  if(language==="php")return `<?php
$request = curl_init("${url}");
curl_setopt_array($request, [
    CURLOPT_RETURNTRANSFER => true,
    CURLOPT_HTTPHEADER => ["Authorization: Bearer ${token}"]
]);
echo curl_exec($request);
curl_close($request);`;
  if(language==="java")return `var request = java.net.http.HttpRequest.newBuilder(
    java.net.URI.create("${url}"))
    .header("Authorization", "Bearer ${token}")
    .GET()
    .build();
var result = java.net.http.HttpClient.newHttpClient()
    .send(request, java.net.http.HttpResponse.BodyHandlers.ofString());
System.out.println(result.body());`;
  if(language==="go")return `package main

import ("fmt"; "net/http"; "time")

func main() {
    req, err := http.NewRequest("GET", "${url}", nil)
    if err != nil { panic(err) }
    req.Header.Set("Authorization", "Bearer ${token}")
    client := http.Client{Timeout: 10 * time.Second}
    response, err := client.Do(req)
    if err != nil { panic(err) }
    defer response.Body.Close()
    fmt.Println(response.StatusCode)
}`;
  if(language==="dotnet")return `using System.Net.Http.Headers;

using var client = new HttpClient();
client.DefaultRequestHeaders.Authorization =
    new AuthenticationHeaderValue("Bearer", "${token}");
var result = await client.GetStringAsync(
    "${url}");
Console.WriteLine(result);`;
  return `curl -X GET '${url}' ${String.fromCharCode(92)}
  -H 'Authorization: Bearer ${token}' ${String.fromCharCode(92)}
  -H 'Accept: application/json'`;
}
export const integrationSource="https://github.com/Victor-Kipruto-Rop/developers.pesaguard";
const endpoint="https://api.example.invalid/api/v1/transactions";
export const toolExamples={
  openapi:{openapi:"3.1.0",info:{title:"PesaGuard preview example",version:"0.1.0",description:"Illustrative only. Not a published API contract."},
    servers:[{url:"https://api.example.invalid"}],paths:{"/api/v1/transactions":{get:{summary:"List sample transactions",responses:{"200":{description:"Illustrative successful response"}}}}}},
  postman:{info:{name:"PesaGuard preview example",description:"Illustrative only. The request targets a non-routable placeholder.",
    schema:"https://schema.getpostman.com/json/collection/v2.1.0/collection.json"},
    item:[{name:"List sample transactions",request:{method:"GET",header:[{key:"Accept",value:"application/json"}],url:endpoint}}]},
} as const;
