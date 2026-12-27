import {testReceipts} from './receipts.mjs'
import {testOrders} from './orders.mjs'
import {Client} from 'pg'
import assert from 'node:assert/strict'
import {randomUUID as id} from 'node:crypto'

// Runs only in the fresh scratch database created by scripts/database-check.mjs.
export async function testTransactions(db,config,captureSnapshot){
 assert.match(config.database,/^cafe_test_[0-9a-f]{32}$/)
 const owner=new Client(config),staff=new Client(config),buyer=new Client(config)
 async function as(client,email,aal){
  const sub=id(),session=id()
  await db.query('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[sub,email])
  await db.query('insert into auth.sessions(id,user_id) values($1,$2)',[session,sub])
  await client.connect()
  await client.query("set role authenticated")
  await client.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub,session_id:session,aal,role:'authenticated'})])
  return sub
 }
 const rpc=async(client,name,values=[])=>{
 const statement='select public.cafe_'+name+'('+values.map((_,i)=>'$'+(i+1)).join(',')+') value'
 return (await client.query(statement,values)).rows[0].value
 }
 try{
 await as(owner,'owner@integration.test','aal2')
 const employee=await as(staff,'staff@integration.test','aal1')
 await as(buyer,'customer@integration.test','aal1')
 const code=await rpc(db,'issue_owner_invite',['owner@integration.test'])
 const c=await rpc(owner,'open_workspace',[code,'Test café','A','unique',10])
 const w=await rpc(owner,'workspace'),o=w.outlets[0].id
 assert.equal(w.cafe.id,c)
 assert.equal(await rpc(owner,'open_workspace',[code,'Test café','A','unique',10]),c,'a repeat after a lost reply gives the same restaurant')
 const branch=await rpc(owner,'manage_team',[c,'add_outlet',null,null,'B','daily',true,id()])
 const invite=await rpc(owner,'invite_staff',[c,branch,'staff@integration.test'])
 await rpc(staff,'accept_invite',[invite])
 const team=await rpc(owner,'team',[c])
 assert.equal(team.staff[0].id,employee)
 await rpc(owner,'reward',[c,'save',null,'Premium coffee','Regular',1000,30000,id()])
 await rpc(owner,'reward',[c,'activate'])
 const {cafe,rewards}=await rpc(staff,'workspace')
 const phone='+919820011119'
 const person=await rpc(staff,'register_loyalty_customer',[c,branch,phone,'Indu',true,'customer@integration.test'])
 assert.equal((await rpc(owner,'find_loyalty_customer',[c,o,phone])).id,person.id)
 await rpc(buyer,'link_customer',[person.code])
 await assert.rejects(rpc(buyer,'directory',[c]),/access/i)
 const earn=[c,o,person.id,id(),'Earn-1',1200000,cafe.rule]
 const [a,b]=await Promise.all([rpc(owner,'record_loyalty_sale',earn),rpc(owner,'record_loyalty_sale',earn)])
 assert.equal(a.id,b.id)
 assert.equal(a.balance.pending,1200)
 const reward=[c,branch,person.id,rewards[0].version,30000,id(),cafe.rule]
 await assert.rejects(rpc(staff,'request_reward',reward),/INSUFFICIENT/)
 await db.query("update public.loyalty_ledger set available_on=cafe_private.today() where sale_id=$1",[a.id])
 const race=await Promise.allSettled([rpc(staff,'request_reward',reward),rpc(owner,'request_reward',[c,o,...reward.slice(2,5),id(),cafe.rule])])
 assert.equal(race.filter(r=>r.status==='fulfilled').length,1)
 const claim=(await rpc(buyer,'portal',[c])).claims[0]
 await assert.rejects(rpc(staff,'claim',[claim.id,'approve']),/verified customer/)
 await rpc(buyer,'claim',[claim.id,'approve'])
 assert.equal((await rpc(buyer,'portal',[c])).customer.reserved,1000)
 const final=[c,claim.o,person.id,id(),'ABC-22',30000,cafe.rule,claim.id,'TILL1','2026-01-01']
 // The reward is given on the bill of a table order, which that one bill pays.
 const cashier=claim.o===o?owner:staff
 const plate=await rpc(owner,'menu_manage',[c,'save',null,'Thali','','Food',31500,true,id()])
 const order=await rpc(cashier,'staff_order_create',[c,claim.o,null,person.id,JSON.stringify([{id:plate,quantity:1}]),null,id()])
 await assert.rejects(rpc(cashier,'record_loyalty_sale',final),/CHECK_ORDERS/)
 const sale=await rpc(cashier,'record_loyalty_sale',[...final,[order.id],[]])
 const settled=(await rpc(cashier,'orders',[c,claim.o])).find(x=>x.id===order.id)
 assert.deepEqual([settled.payment,settled.bill,settled.earned],['paid',sale.receipt,30])
 assert.equal((await rpc(cashier,'order_update',[order.id,'mark_paid'])).earned,30)
 for(const step of ['start_preparing','mark_ready','mark_served'])await rpc(cashier,'order_update',[order.id,step])
 assert.deepEqual(sale.balance,{available:200,pending:30,reserved:0})
 await assert.rejects(rpc(owner,'record_loyalty_sale',[...final.slice(0,3),id(),'OTHER',...final.slice(5)]),/APPROVAL/)
 assert.equal((await rpc(buyer,'my_history',[c])).length,2)
 assert.equal((await rpc(owner,'overview',[c,null,(await db.query("select cafe_private.today()::text d")).rows[0].d])).redeemed,1)
 await rpc(owner,'reverse_loyalty_sale',[c,sale.id,'Test undo',id()])
 assert.deepEqual((await rpc(buyer,'portal',[c])).customer.available,1200)
 const caseId=await rpc(buyer,'privacy',[c,'access'])
 assert.equal((await rpc(owner,'cases',[c]))[0].id,caseId)
 assert.equal((await rpc(owner,'export',[c,person.id])).phone,phone)
 await rpc(owner,'close_case',[c,caseId,'Verified in person'])
 await testReceipts(db,config,c,person.id)
 // Another tab or phone of someone who is already signed in.
 const second=client=>async()=>{
  const twin=new Client(config),{rows:[{claims}]}=await client.query("select current_setting('request.jwt.claims') claims")
  await twin.connect()
  await twin.query('set role authenticated')
  await twin.query("select set_config('request.jwt.claims',$1,false)",[claims])
  return twin
 }
 await testOrders(db,rpc,{c,outlet:branch,owner:Object.assign(owner,{second:second(owner)}),staff,person:person.id,buyer:{client:buyer,second:second(buyer)}})
 let snapshot
 if(captureSnapshot){
  await rpc(buyer,'club',[c,'preferences',{sms:true,whatsapp:true,birthday:'02-29',anniversary:'10-20'}])
  await rpc(buyer,'club',[c,'feedback',{stars:4,note:'Restore rehearsal'}])
  for(const channel of ['portal','sms']){
   await db.query("insert into cafe_private.campaigns(org,title,channel,audience,recurring,starts,body,gift,template,header,rate) values($1,'Snapshot',$2,'all',false,now(),'Rehearsal','Cookie','demo','COFFEE',20)",[c,channel])
  }
  await db.query('select cafe_private.run_campaigns($1,true)',[c])
  snapshot=await captureSnapshot(config.database,c,employee,owner,buyer)
 }
 await rpc(owner,'revoke_staff',[c,employee])
 await assert.rejects(rpc(staff,'find_loyalty_customer',[c,branch,phone]),/access/i)
 await rpc(buyer,'privacy',[c,'withdraw'])
 await assert.rejects(rpc(buyer,'portal',[c]),/verified customer/)
 console.log('PASS invitation, staff, enrolment, two simultaneous outlets, approval, 200 + 30, privacy and revocation')
 return snapshot
 } finally{await Promise.allSettled([owner.end(),staff.end(),buyer.end()])}
}
