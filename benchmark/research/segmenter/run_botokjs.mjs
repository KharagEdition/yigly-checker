import fs from 'node:fs'
import { Trie, BoSyl, WordTokenizer } from './vendor/moksamedia-botok-js/src/index.js'
import { loadDialectPack } from './vendor/moksamedia-botok-js/scripts/load-dialect-pack.mjs'
const D='../../data/'
const load=(f,k)=>fs.readFileSync(D+f,'utf8').split('\n').filter(Boolean).map(l=>JSON.parse(l)[k])
const sets={gi:load('grammar/bo.jsonl','input'),ge:load('grammar/bo.jsonl','expected'),ti:load('translation/bo-en.jsonl','input')}
const rss=()=>Math.round(process.memoryUsage().rss/1e6)
const m0=rss(); let t=performance.now()
const pack=loadDialectPack('./vendor/moksamedia-botok-js/reference/dialect-pack/general')
const trie=Trie.fromDialectPack(BoSyl,{main:pack.main,custom:pack.custom})
const wt=new WordTokenizer(trie)
console.log(`botok-js build trie from TSV: ${(performance.now()-t).toFixed(0)}ms rss ${m0}->${rss()}MB`)
const opt={splitAffixes:false}
let chars=0,bad=0;const out={}
t=performance.now()
for(const [k,arr] of Object.entries(sets)){out[k]=arr.map(s=>{chars+=s.length;const toks=wt.tokenize(s,opt);let p=0;const r=toks.map(x=>{const a=x.start??p;return [x.text,a,a+x.len]});if(toks.map(x=>x.text).join('')!==s)bad++;return r})}
const el=performance.now()-t
console.log(`tokenize ${chars} chars ${el.toFixed(0)}ms => ${(el/chars*1000).toFixed(1)} ms/1000chars; rss ${rss()}MB; non-tiling ${bad}`)
fs.writeFileSync('botokjs_out.json',JSON.stringify(out))
// agreement with python
const py=JSON.parse(fs.readFileSync('botok_out.json','utf8'))
let tp=0,np=0,nj=0,exact=0,n=0
for(const k of Object.keys(sets))py[k].forEach((a,i)=>{const b=out[k][i];const sa=new Set(a.map(x=>x[2])),sb=new Set(b.map(x=>x[2]));np+=sa.size;nj+=sb.size;for(const e of sa)if(sb.has(e))tp++;n++;if(a.length===b.length&&a.every((x,j)=>x[0]===b[j][0]))exact++})
console.log(`agreement with python botok: boundary F1 ${(2*tp/(np+nj)).toFixed(5)}, identical docs ${exact}/${n}`)
