export type Reward={id:string,version:string,item:string,size:string,cost:number,minimum:number,active:boolean}
export type Outlet={id:string,name:string,numbering:'daily'|'unique',active:boolean}
export type Workspace={user:string,email:string,aal:string,cafe:null|{id:string,name:string,role:'owner'|'staff',ready:boolean,rate:number,rule:string},outlets:Outlet[],rewards:Reward[],links:{id:string,name:string}[]}
export type Balance={available:number,pending:number,reserved:number}
export type Customer=Balance & {id:string,name:string,last4:string,linked:boolean,code?:string}
export type Claim={id:string,c:string,o:string,outlet:string,name:string,customer:string,item:string,cost:number,amount:number,status:'requested'|'approved'|'expired'|'cancelled'|'declined'|'completed'|'released',expires:string,at:string,original:string|null,rule:string}
export type Sale={id:string,receipt:string,customer:string,name:string,o:string,outlet:string,at:string,earned:number,spent:number,eligible:number,status:'completed'|'corrected'|'reversed',item:string|null,rate:number,actor:string,reason:string|null,previous:string|null,replacement:string|null,reversed_at:string|null,rule:string,reward_version:string|null,balance:Balance | null}
export async function call<T>(op:string,params:Record<string,unknown>={}):Promise<T>{
 let res,reply;
 try{
 res=await fetch('/api/cafe',{method:'POST',cache:'no-store',headers:{'Content-Type':'application/json'},body:JSON.stringify({op,params})})
 reply=await res.json()
 }catch{throw Error('Connection interrupted. Check the saved status before retrying.')}
 if(!res.ok)throw Error(reply.error||'This action is unavailable. Please try again.')
 return reply.data as T
}
