import fs from 'node:fs'
import { segment } from './segment.mjs'
const rows=fs.readFileSync('../../data/grammar/bo.jsonl','utf8').split('\n').filter(Boolean).map(l=>JSON.parse(l))
const py=JSON.parse(fs.readFileSync('botok_out.json','utf8')).ge
const greedy=process.argv[2]==='greedy'
const c=new Map()
rows.forEach((r,i)=>{const s=r.expected;const mine=segment(s,{greedy}).filter(x=>x.isWord);const ref=py[i].filter(x=>/[ཀ-ྼ]/.test(x[0]))
 const rs=new Set(ref.map(x=>x[1]+':'+x[2])),ms=new Set(mine.map(x=>x.start+':'+x.end))
 // group by differing regions: print my tokens not in ref with botok's
 for(const m of mine){ if(rs.has(m.start+':'+m.end))continue; const key='MINE '+m.text.replace(/་$/,'')+' || BOTOK '+ref.filter(x=>x[1]<m.end&&x[2]>m.start).map(x=>x[0].replace(/་$/,'')).join('+'); c.set(key,(c.get(key)||0)+1)}})
console.log([...c].sort((a,b)=>b[1]-a[1]).slice(0,40).map(x=>x[1]+'  '+x[0]).join('\n'))
