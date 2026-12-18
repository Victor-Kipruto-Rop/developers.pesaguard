"use client";
import { useId,useState } from "react";
import { Area, Bar, CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { num } from "./request-log-controls";

type Item={label:string;start:number;end?:number};
export type PlotSeries={key:string;label:string;color:string;kind?:"line"|"area"|"bar";dashed?:boolean;stack?:string};
const short=(value:number)=>new Intl.NumberFormat("en-KE",{notation:"compact",maximumFractionDigits:1}).format(value);
export function UsagePlot<T extends Item>({items,series,limit,pick,bucket="",height=245,metric=short,ariaLabel}:{items:T[];series:PlotSeries[];
 limit?:{value:number;label:string};pick?:(key:string)=>void;bucket?:string;height?:number;metric?:(n:number)=>string;ariaLabel:string}){
 const id=useId(),[hidden,setHidden]=useState<string[]>([]);
 const shown=series.filter(s=>!hidden.includes(s.key));
 const width=(items.length>60)?9:12;
 if(!items.length)return <p className="state">No data for this range.</p>;
 return <div className="us-plot" aria-label={ariaLabel}>
  <div className="us-chart-frame" style={{height}}>
   <ResponsiveContainer width="100%" height="100%" aspect={undefined} initialDimension={{width:640,height}}>
    <ComposedChart data={items} margin={{top:12,right:12,left:0,bottom:0}} onClick={state=>{
     if(!pick||state.activeTooltipIndex==null)return;
     const point=items[Number(state.activeTooltipIndex)];if(!point?.end)return;
     const key=point.start+":"+point.end;pick(key===bucket?"":key);
    }}>
     <CartesianGrid stroke="#E5E7EB" strokeDasharray="3 4" vertical={false}/>
     <XAxis dataKey="label" tick={{fontSize:10,fill:"#6B7280"}} minTickGap={35} axisLine={false} tickLine={false}/>
     <YAxis width={45} tick={{fontSize:10,fill:"#6B7280"}} axisLine={false} tickLine={false} tickFormatter={metric} allowDecimals={false}
       domain={limit?[0,(dataMax:number)=>Math.max(dataMax,limit.value)*1.12]:[0,"auto"]}/>
     <Tooltip formatter={(n,name)=>[metric(Number(n)),name]} contentStyle={{borderRadius:8,border:"1px solid #E5E7EB",fontSize:12}}/>
     {limit&&<ReferenceLine y={limit.value} stroke="#D97706" strokeDasharray="6 4" label={{position:"insideTopRight",value:limit.label,fill:"#92400E",fontSize:10}}/>}
     {shown.map(s=>s.kind==="bar"?<Bar key={s.key} name={s.label} dataKey={s.key} fill={s.color} stackId={s.stack} maxBarSize={width} isAnimationActive={false}/>:
      s.kind==="area"?<Area key={s.key} name={s.label} dataKey={s.key} stroke={s.color} fill={s.color} fillOpacity={.11} strokeWidth={2} type="monotone" isAnimationActive={false}/>:
      <Line key={s.key} name={s.label} dataKey={s.key} stroke={s.color} type="linear" dot={items.length===1} strokeWidth={s.dashed?1.4:2} strokeDasharray={s.dashed?"5 4":undefined} isAnimationActive={false}/>)}
    </ComposedChart>
   </ResponsiveContainer>
  </div>
  <div className="us-legend" role="group" aria-label={ariaLabel+" series"}>{series.map(s=><button type="button" key={s.key} aria-pressed={!hidden.includes(s.key)}
   onClick={()=>setHidden(hidden.includes(s.key)?hidden.filter(k=>k!==s.key):shown.length===1?hidden:[...hidden,s.key])}><i style={{background:s.color}}/>{s.label}</button>)}</div>
  {pick&&<label htmlFor={id} className="us-bucket">Breakdown interval <select id={id} value={items.some(p=>p.start+":"+p.end===bucket)?bucket:""}
   onChange={e=>pick(e.target.value)}><option value="">Full date range</option>{items.filter(p=>p.end!==undefined).map((p,i)=><option key={p.start} value={p.start+":"+p.end}>{p.label}{i===0?" UTC":""}</option>)}</select></label>}
 </div>;
}
export const colors={indigo:"#4F46E5",green:"#15803D",amber:"#D97706",red:"#DC2626",violet:"#7C3AED",grey:"#64748B",blue:"#2563EB"};
export const integer=(n:number)=>num(n);
