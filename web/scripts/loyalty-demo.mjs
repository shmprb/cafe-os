import {Client} from 'pg'
export async function seedLoyalty(customers,user,staff,local,fixture){
 const db=new Client({...local,database:"postgres"})
 await db.connect()
 try{
 await db.query("begin")
 for(const [i,x] of customers.entries()){
 const ids=[x.organisation_id,x.id]
 await db.query("insert into public.loyalty_accounts values($1,$2) on conflict do nothing",ids)
 await db.query("insert into cafe_private.customer_contacts values($1,$2,$3) on conflict do nothing",[...ids,fixture?.phone ?? ['+919820011111','+919820022222','+919820011111'][i]])
 if(i===0)await db.query("insert into cafe_private.customer_portal_links(organisation_id,customer_id,user_id) values($1,$2,$3) on conflict do nothing",[...ids,user])
 if(i!==1){
 const result=await db.query("select id from public.loyalty_rewards where organisation_id=$1",[ids[0]])
 if(!result.rowCount){
 for(const [title,price,min] of [['Cookie',250,15000],['Cappuccino',500,20000],['Premium coffee',1000,30000],['Sandwich',2000,50000]]){
 const reward=(await db.query("insert into public.loyalty_rewards(organisation_id) values($1) returning id",[ids[0]])).rows[0].id
 const v=(await db.query("insert into public.loyalty_reward_versions(organisation_id,reward_id,item,size,cost,minimum) values($1,$2,$3,'Regular',$4,$5) returning id",[ids[0],reward,title,price,min])).rows[0].id
 await db.query("update public.loyalty_rewards set current_version=$1 where id=$2",[v,reward])
 }
 }
 const menu=await db.query("select 1 from public.menu_items where organisation_id=$1 limit 1",[ids[0]])
 if(!menu.rowCount){
 for(const [name,description,category,price] of [
  ['Filter coffee','Fresh South Indian filter coffee','Drinks',8000],
  ['Masala chai','Hot tea with ginger and cardamom','Drinks',6000],
  ['Cappuccino','Espresso with steamed milk','Drinks',18000],
  ['Cold coffee','Chilled coffee with milk','Drinks',16000],
  ['Veg sandwich','Grilled vegetable sandwich','Food',16000],
  ['Masala dosa','Crisp dosa with potato filling','Food',18000],
  ['Chocolate brownie','Warm fudge brownie','Food',14000],
 ]) await db.query("insert into public.menu_items(organisation_id,name,description,category,price_paise) values($1,$2,$3,$4,$5)",[ids[0],name,description,category,price])
 }
 const tables=await db.query("select 1 from public.dining_tables where organisation_id=$1 limit 1",[ids[0]])
 if(!tables.rowCount){
 await db.query("insert into public.dining_tables(organisation_id,outlet_id,label,token) select o.organisation_id,o.id,'Table 1',md5(o.organisation_id::text||o.id::text||'T1') from public.outlets o where o.organisation_id=$1 and o.active",[ids[0]])
 }
 await db.query("update public.organisations set ready=true where id=$1",[ids[0]])
 }
 }
 const a=customers[0]
 const {rows}=await db.query("insert into public.loyalty_receipts(organisation_id,outlet_id,number) values($1,$2,$3) on conflict do nothing returning id",[a.organisation_id,a.registration_outlet_id,fixture?.receipt ?? 'CC-DEMO-001'])
 if(rows.length){
 await db.query("select set_config('request.jwt.claim.sub',$1,true)",[staff])
 const {rows:[{id}]}=await db.query("select (cafe_private.write_sale(id,$2,$3,gen_random_uuid(),$4,1200000,rule_id,null)).id from public.organisations where id=$1",[a.organisation_id,a.registration_outlet_id,a.id,rows[0].id])
 await db.query("update public.loyalty_sales set recorded_at=now()-interval '2 days' where id=$1",[id])
 await db.query("update public.loyalty_ledger set recorded_at=now()-interval '2 days',available_on=cafe_private.today()-1 where sale_id=$1",[id])
 await db.query("update public.cafe_audit_events set occurred_at=now()-interval '2 days' where subject_id=$1",[id])
 }
 await db.query("commit")
 }finally{await db.end()}
}
