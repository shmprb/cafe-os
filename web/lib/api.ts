export type Reward={id:string,version:string,item:string,size:string,cost:number,minimum:number,active:boolean}
export type MenuItem={id:string,name:string,description:string,category:string,price:number,active:boolean}
export type DiningTable={id:string,outlet_id:string,outlet:string,label:string,active:boolean,token:string}
export type OrderLine={name:string,price:number,quantity:number,line_total:number}
export type CafeOrder={id:string,number:string,channel:'qr'|'staff',status:'received'|'preparing'|'ready'|'served'|'cancelled',payment:'unpaid'|'paid',total:number,note:string,at:string,outlet:string,outlet_id:string,table:string|null,table_id:string|null,customer:string,customer_id:string,earned:number,reason:string|null,items:OrderLine[]}
export type OrderContext={cafe:{id:string,name:string},outlet:{id:string,name:string},tables:{id:string,label:string}[],menu:MenuItem[]}
export type TableOrder={cafe:{id:string,name:string},outlet:{id:string,name:string},table:{id:string,label:string},customer:{id:string,name:string},menu:MenuItem[],orders:CafeOrder[]}
export type Outlet={id:string,name:string,numbering:'daily'|'unique',active:boolean}
export type Workspace={user:string,email:string,aal:string,cafe:null|{id:string,name:string,role:'owner'|'staff',ready:boolean,rate:number,rule:string},outlets:Outlet[],rewards:Reward[],links:{id:string,name:string}[]}
export type Balance={available:number,pending:number,reserved:number}
export type Customer=Balance & {id:string,name:string,last4:string,linked:boolean,code?:string}
export type Claim={id:string,c:string,o:string,outlet:string,name:string,customer:string,item:string,cost:number,amount:number,status:'requested'|'approved'|'expired'|'cancelled'|'declined'|'completed'|'released',expires:string,at:string,original:string|null,rule:string}
export type Sale={id:string,receipt:string,customer:string,name:string,o:string,outlet:string,at:string,earned:number,spent:number,eligible:number,status:'completed'|'corrected'|'reversed',item:string|null,rate:number,actor:string,reason:string|null,previous:string|null,replacement:string|null,reversed_at:string|null,rule:string,reward_version:string|null,balance:Balance | null}
export type ApiFailure={status?:number,code?:string}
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
}
export async function call<T>(op:string,params:Record<string,unknown>={}):Promise<T>{
 let res:Response,reply:unknown
 try{
  res=await fetch('/api/cafe',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({op,params})})
 }catch{
  throw new ApiError('Connection interrupted. Check the saved status before retrying.')
 }
 try{
  reply=await res.json()
 }catch{
  if(!res.ok)throw new ApiError('This action is unavailable. Please try again.',{status:res.status})
  throw new ApiError('Connection interrupted. Check the saved status before retrying.')
 }
 const record=typeof reply==='object'&&reply!==null?reply as {error?:unknown,code?:unknown,data?:unknown}:{}
 if(!res.ok)throw new ApiError(typeof record.error==='string'&&record.error?record.error:'This action is unavailable. Please try again.',{status:res.status,code:typeof record.code==='string'?record.code:undefined})
 return record.data as T
}
