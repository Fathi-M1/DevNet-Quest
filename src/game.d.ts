import type { Question } from './engine/model'

export const GAME_KEY: 'devnetquest-game-v2'
export type PowerId = 'filter' | 'ping' | 'trace' | 'retransmit'
export const POWERS: Record<PowerId,{name:string; cost:number; key:string}>
export const BADGES: string[]
export const RANKS: [string,number][]
export function multiplier(uptime:number): number
export function rankFor(earned:number, mastered:number): string

export interface ServerRecord {
  bars:number; mistake:boolean; everMastered:boolean; everRedeemed:boolean
  attempts:number; correct:number; admitted:boolean; retryAt:number|null
}
export interface GameCard {
  id:string; selection:string[]; submitted:boolean; result:boolean|null
  hidden:string[]; hint:string|null; traced:boolean; undo:{bars:number; uptime:number; links:number}|null
}
export interface BossState {
  ids:string[]; cards:GameCard[]; cursor:number; answers:string[][]; finished:boolean
  score:number|null; health:number; missed:string[]
}
export interface GameSettings {sound:boolean; motion:boolean}
export interface GameState {
  version:2; region:string; pool:string[]; waiting:string[]; records:Record<string,ServerRecord>
  turn:number; lastId:string|null; card:GameCard|null; boss:BossState|null; bossTickets:number
  uptime:number; bestUptime:number; links:number; bandwidth:number; earned:number
  answered:number; correct:number; usedPowers:number; redeemed:number; cleanRun:number
  badges:string[]; restoredRegions:string[]; completed:boolean; retransmitUsed:boolean; settings:GameSettings
}
export class NetworkGame {
  constructor(questions:Question[], modules?:{id?:string;number?:number;title:string}[],
    options?:{storage?:Pick<Storage,'getItem'|'setItem'>|null;random?:()=>number})
  state:GameState
  questions:Question[]
  byId:Map<string, Question>
  effect:string|null
  events:string[]
  storageWarning:string
  get card():GameCard|null
  get question():Question|null
  get canSubmit():boolean
  get mastered():number
  get rank():string
  get summary():{answered:number;correct:number;accuracy:number;earned:number;bestUptime:number;usedPowers:number}
  moduleId(question:Question):string
  regionStats(region:string):{total:number;mastered:number}
  save():boolean
  reload():boolean
  reset():void
  setSettings(values:Partial<GameSettings>):void
  setRegion(region:string):void
  select(optionId:string,row?:number):boolean
  submit(expectedQuestionId?:string):void
  next():void
  powerStatus(key:PowerId):{available:boolean;reason:string}
  usePower(key:PowerId):boolean
  startBoss():boolean
  closeBoss():void
}
