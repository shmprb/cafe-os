export type Reward={id:string,version:string,item:string,size:string,cost:number,minimum:number,active:boolean}
export type MenuItem={id:string,name:string,description:string,category:string,price:number,active:boolean}
export type DiningTable={id:string,outlet_id:string,outlet:string,label:string,active:boolean,token:string}
/** A bill from Checkout that may be for an order. */
export type TillBill={id:string,receipt:string,amount:number,at:string,earned:number}
/** An order that a bill from the till may be for. `counted` when it was already paid in Orders. */
export type BillOrder={id:string,number:string,at:string,total:number,counted:boolean,table:string|null,earned:number}
export type OrderLine={name:string,price:number,quantity:number,line_total:number}
export type CafeOrder={id:string,number:string,channel:'qr'|'staff',status:'received'|'preparing'|'ready'|'served'|'cancelled',payment:'unpaid'|'paid',total:number,note:string,at:string,outlet:string,outlet_id:string,table:string|null,table_id:string|null,customer:string,customer_id:string,earned:number,points:'none'|'added'|'reversed'|'moved',reason:string|null,bill:string|null,bills:TillBill[],items:OrderLine[]}
export type OrderContext={cafe:{id:string,name:string},outlet:{id:string,name:string},tables:{id:string,label:string}[],menu:MenuItem[]}
export type TableOrder={cafe:{id:string,name:string},outlet:{id:string,name:string},table:{id:string,label:string},customer:{id:string,name:string},taking:boolean,menu:MenuItem[],orders:CafeOrder[]}
export type Outlet={id:string,name:string,numbering:'daily'|'unique',active:boolean}
export type Workspace={user:string,email:string,aal:string,cafe:null|{id:string,name:string,role:'owner'|'staff',ready:boolean,rate:number,rule:string},outlets:Outlet[],rewards:Reward[],links:{id:string,name:string}[]}
export type Balance={available:number,pending:number,reserved:number}
export type Customer=Balance & {id:string,name:string,last4:string,linked:boolean,code?:string}
export type Claim={id:string,c:string,o:string,outlet:string,name:string,customer:string,item:string,cost:number,amount:number,status:'requested'|'approved'|'expired'|'cancelled'|'declined'|'completed'|'released',expires:string,at:string,original:string|null,rule:string}
export type Sale={id:string,receipt:string,customer:string,name:string,o:string,outlet:string,at:string,earned:number,spent:number,eligible:number,status:'completed'|'corrected'|'reversed',item:string|null,rate:number,actor:string,reason:string|null,previous:string|null,replacement:string|null,reversed_at:string|null,rule:string,reward_version:string|null,balance:Balance | null}
export type ApiFailure={status?:number,code?:string}
/** What a failed call means for the person at the screen. Screens act on this, never on the wording. */
export type FailureMeaning='signed_out'|'two_step'|'no_access'|'unknown'|'refused'
export function safeErrorCode(value:unknown){return typeof value==='string'&&/^[A-Za-z0-9_]{1,64}$/.test(value)?value:undefined}
export class ApiError extends Error{
 readonly status?:number
 readonly code?:string
 constructor(message:string,info:ApiFailure={}){
  super(message)
  this.name='ApiError'
  if(typeof info.status==='number'&&Number.isInteger(info.status)&&info.status>=100&&info.status<=599)this.status=info.status
  this.code=safeErrorCode(info.code)
 }
 get meaning():FailureMeaning{
  if(this.code==='MFA_REQUIRED')return 'two_step'
  if(this.status===401)return 'signed_out'
  if(this.status===403&&this.code!=='ORIGIN_REFUSED')return 'no_access'
  return this.status===undefined||this.status>=500?'unknown':'refused'
 }
}
/** Anything that is not a clear answer from the server leaves the outcome unknown. */
export function meaningOf(failure:unknown):FailureMeaning{return failure instanceof ApiError?failure.meaning:'unknown'}
export const UNKNOWN_OUTCOME='Connection interrupted. Check the saved status before retrying.'

// Set when the server says the sign-in is over, cleared by the next call that works.
let ended:'signed_out'|'two_step'|null=null
const watchers=new Set<()=>void>()
function signIn(next:typeof ended){if(next!==ended){ended=next;watchers.forEach(tell=>tell())}}
export const signInState={get:()=>ended,subscribe:(tell:()=>void)=>{watchers.add(tell);return()=>{watchers.delete(tell)}}}

/** One request to the server. It always ends: a connection that hangs is given up after `limit` milliseconds. */
export async function call<T>(op:string,params:Record<string,unknown>={},limit=20000):Promise<T>{
 const stop=new AbortController(),timer=setTimeout(()=>stop.abort(),limit)
 let res:Response,reply:unknown
 try{
  res=await fetch('/api/cafe',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({op,params}),signal:stop.signal})
  reply=await res.json().catch(failure=>{if(res.ok||stop.signal.aborted)throw failure})
 }catch{
  throw new ApiError(UNKNOWN_OUTCOME)
 }finally{clearTimeout(timer)}
 const record=typeof reply==='object'&&reply!==null?reply as {error?:unknown,code?:unknown,data?:unknown}:{}
 if(res.ok){signIn(null);return record.data as T}
 const failure=new ApiError(typeof record.error==='string'&&record.error?record.error:'This action is unavailable. Please try again.',{status:res.status,code:typeof record.code==='string'?record.code:undefined})
 if(failure.meaning==='signed_out'||failure.meaning==='two_step')signIn(failure.meaning)
 throw failure
}
/**
 * For a change that carries a request id. The server recognises a repeat, so an unknown outcome is
 * settled by sending the very same request again. A clear answer, yes or no, is never repeated.
 */
export async function callOnce<T>(op:string,params:Record<string,unknown>,pauses=[800,2500]):Promise<T>{
 for(const pause of pauses){
  try{return await call<T>(op,params)}
  catch(failure){if(meaningOf(failure)!=='unknown')throw failure}
  await new Promise(done=>setTimeout(done,pause))
 }
 return call<T>(op,params)
}
