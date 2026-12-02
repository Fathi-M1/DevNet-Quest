import type { Bank, Question } from './engine/model.ts'
export interface Module { id:string; title:string; topics:{title:string; section:string; page:number}[] }
export interface Mission { title:string; part:number; parts:number; questions:Question[]; module?:Module }
// Keep every occurrence. Balance missions across a module, e.g. 21 becomes 11+10.
export function missions(questions:Question[], modules:Module[], bank:Bank):Mission[] {
  const groups = new Map<string,Question[]>()
  for(const mod of modules) groups.set(mod.title,[])
  for(const q of questions) {
    if(q.bank !== bank) continue
    if(!groups.has(q.module)) groups.set(q.module,[])
    groups.get(q.module)!.push(q)
  }
  const result:Mission[]=[]
  let small: Question[]=[]
  const add=(title:string,rows:Question[],module?:Module)=>{
    const parts=Math.ceil(rows.length/20)
    for(let i=0;i<parts;i++) {
      result.push({title,part:i+1,parts,questions:rows.slice(Math.ceil(i*rows.length/parts),Math.ceil((i+1)*rows.length/parts)),module})
    }
  }
  for(const [title,rows] of groups) {
    if(!rows.length) continue
    if(rows.length<10) {small=small.concat(rows); continue}
    add(title,rows,modules.find(m=>m.title===title))
  }
  if(small.length && small.length<10 && result.length) {
    const tail=result.pop()!
    if(tail.parts>1) result.filter(m=>m.title===tail.title).forEach(m=>m.parts--)
    add('Cross-module review',[...tail.questions,...small])
  } else if(small.length) {
    const title=new Set(small.map(q=>q.module)).size===1?small[0].module:'Cross-module review'
    add(title,small,modules.find(m=>m.title===title))
  }
  return result
}
export function chapters<T>(items:T[]):T[][] {
  const count=Math.ceil(items.length/8)
  return Array.from({length:count},(_,i)=>items.slice(Math.ceil(i*items.length/count),Math.ceil((i+1)*items.length/count)))
}
