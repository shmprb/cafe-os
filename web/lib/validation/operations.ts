import { z } from "./zod";
import {email,indianMobile,optionalPhone,words} from "./fields";
import {cleanCode} from "./typed";
export {parseEnquiryInput} from "./enquiry";
const id=z.uuid(),text=words.min(1).max(100),reason=words.min(1).max(240),typedCode=z.string().transform(cleanCode);
const amount=z.int().min(1).max(100000000),mode=z.enum(["daily","unique"]),rate=z.int().min(0).max(30);
const c=id,o=id,customer=id,rule=id,req=id,sale=id,claim=id,code=typedCode.pipe(z.string().toLowerCase().regex(/^(?:[0-9a-f]{32}|[0-9a-f]{64})$/));
const phone={p_cafe:c,p_outlet:o,p_phone:indianMobile};
const orderItems=z.array(z.object({id,quantity:z.int().min(1).max(20)})).min(1).max(30);
const orderNote=words.max(240);
const ids=z.array(id).max(200);
const tableToken=z.string().trim().regex(/^[0-9a-f]{32}$/);
const page_no=z.int().min(0).max(100000).optional(),search=text.nullish(),day=z.iso.date();
const operations:Record<string,z.ZodRawShape>={
 marketing:{c,action:z.enum(['read','brand','channels','create','pause','resume','redeem']),payload:z.union([
  z.strictObject({}),z.strictObject({id}),z.strictObject({code:typedCode.pipe(z.string().regex(/^[0-9a-f]{12}$/i))}),
  z.strictObject({title:text.max(60),colour:z.string().regex(/^#[a-f0-9]{6}$/i),logo:words.max(11000),review:words.max(500),reward:words.max(80)}),
  z.strictObject({sms_header:words.max(6),wa_header:words.max(60)}),
  z.strictObject({id,title:text.max(60),body:words.min(1).max(360),gift:words.max(80),channel:z.enum(['sms','whatsapp','portal']),audience:z.enum(['all','welcome','first','repeat','inactive','birthday','anniversary']),recurring:z.boolean(),starts:z.iso.datetime().nullable(),template:words.max(100),rate:z.int().min(0).max(100000)})
 ])},
 club:{c,action:z.enum(['read','feedback','refer','preferences']),payload:z.union([z.strictObject({}),z.strictObject({invite:id}),z.strictObject({stars:z.int().min(1).max(5),note:words.max(500)}),z.strictObject({sms:z.boolean(),whatsapp:z.boolean(),birthday:z.string().regex(/^\d\d-\d\d$/).nullable(),anniversary:z.string().regex(/^\d\d-\d\d$/).nullable()})])},
 owner_subscription:{c:id.nullish()},business_profile_save:{c,legal_name:words.min(1).max(120),contact_email:email,contact_phone:optionalPhone,gstin:words.max(15),address:words.max(400)},
 subscription_purchase:{c,plan_code:z.enum(['single-outlet','multi-outlet']),request_id:id},subscription_cancel:{c},subscription_reactivate:{c},
 founder_crm:{},founder_enquiry_update:{eid:id,new_status:z.enum(['new','in_review','resolved']),note:words.max(600)},
 founder_business_review:{c,new_status:z.enum(['pending','reviewed','needs_changes']),note:words.max(600),profile_version:z.iso.datetime({offset:true})},
 founder_simulation_opt_in:{c,enabled:z.boolean()},
 workspace:{},open_workspace:{cafe_name:text,outlet_name:text,mode,rate},accept_invite:{p_code:code},team:{c},
 invite_staff:{p_cafe:c,p_outlet:o,p_email:email},revoke_staff:{p_cafe:c,p_user:id},
 manage_team:{c,op:z.enum(['assign','cancel_invite','add_outlet','edit_outlet']),target:id.nullish(),assignments:z.array(id).max(100).nullish(),outlet_name:text.nullish(),mode:mode.nullish(),enabled:z.boolean().optional(),req:req.nullish()},
 set_earn_rate:{p_cafe:c,p_rate:rate},reward:{c,op:z.enum(['save','pause','resume','activate']),target:id.nullish(),item_name:text.nullish(),serving:text.max(30).nullish(),price:z.int().min(1).max(1000000).nullish(),min_paise:amount.nullish(),req:req.nullish()},
 find_loyalty_customer:phone,register_loyalty_customer:{...phone,p_name:text,email_address:email.nullish(),agree:z.literal(true)},issue_link:{c,customer,email_address:email,evidence:reason},link_customer:{code},join_loyalty:{c,p_name:text,p_phone:indianMobile,agree:z.literal(true)},
 request_reward:{c,o,customer,amount,req,rule,version:id,original:id.nullish()},
 claim:{claim,op:z.enum(['status','approve','decline','cancel','release']),reason:reason.nullish()},
 portal:{c},recovery:{c},record_loyalty_sale:{c,o,customer,req,amount,rule,receipt_no:text.max(64),claim:claim.nullish(),series:text.max(20).nullish(),business_day:day.nullish(),orders:ids.nullish(),apart:ids.nullish()},
 checkout_claim:{c,o,req},result:{c,req},correct:{c,sale,reason,req,customer,claim:claim.nullish()},reverse_loyalty_sale:{c,sale,reason,req},
 overview:{c,o:o.nullable(),day},history:{c,o:o.nullish(),start_day:day.nullish(),end_day:day.nullish(),search,filter_status:text.nullish(),customer:customer.nullish(),sale:sale.nullish(),page_no},
 my_history:{c,page_no},directory:{c,search,page_no},audit:{c,page_no},privacy:{c,op:z.enum(['access','erasure','correction','withdraw'])},cases:{c},
 close_case:{c,case_id:id,reason,corrected_name:text.nullish()},export:{c,customer},
 setup_menu:{c,req,items:z.array(z.strictObject({name:text,price:z.int().min(100).max(100000000)})).max(200),photo:z.string().max(1500000).startsWith("/9j/").regex(/^[a-zA-Z0-9+/]+={0,2}$/).nullable()},
 menu:{c},menu_manage:{c,op:z.enum(['save','pause','resume']),target:id.nullish(),item_name:text.max(100).nullish(),description:words.max(240).nullish(),category:text.max(40).nullish(),price:z.int().min(100).max(100000000).nullish(),enabled:z.boolean().optional(),req:req.nullish()},
 tables:{c},manage_table:{c,op:z.enum(['add','edit','pause','resume']),target:id.nullish(),outlet:id.nullish(),label:words.min(1).max(30).nullish(),req:req.nullish()},
 order_table:{p_token:tableToken},order_place:{p_token:tableToken,p_items:orderItems,p_note:orderNote.nullish(),p_req:id},
 order_context:{c,o},staff_order_create:{c,o,table_id:id.nullish(),customer:id,items:orderItems,note:orderNote.nullish(),req},
 orders:{c,o},bill_orders:{c,o,customer},order_update:{order_id:id,action:z.enum(['start_preparing','mark_ready','mark_served','mark_paid','cancel']),reason:reason.nullish(),bill:id.nullish(),apart:ids.nullish()}
};
export function operation(input:unknown){
 const parsed=z.object({op:z.string().regex(/^cafe_[a-z_]+$/),params:z.unknown()}).safeParse(input);
 if(!parsed.success)return null;
 const {op,params}=parsed.data;const key=op.slice(5);
 if(!Object.hasOwn(operations,key))return null;
 const args=z.strictObject(operations[key]).safeParse(params);
 if(!args.success)return null;
 if(key==="setup_menu" && !args.data.photo)return null;
 return {op,params:args.data};
}
