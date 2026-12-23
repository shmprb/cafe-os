import {z} from "zod";
const id=z.uuid(),text=z.string().trim().min(1).max(100),email=z.email().max(254),reason=z.string().trim().min(1).max(240);
const amount=z.int().min(1).max(100000000),mode=z.enum(["daily","unique"]),rate=z.int().min(0).max(30);
const c=id,o=id,customer=id,rule=id,req=id,sale=id,claim=id,code=z.string().trim().regex(/^(?:[0-9a-f]{32}|[0-9a-f]{64})$/);
const phone={p_cafe:c,p_outlet:o,p_phone:z.string().regex(/^\+91[6-9]\d{9}$/)};
const page_no=z.int().min(0).max(100000).optional(),search=text.nullish(),day=z.iso.date();
const operations:Record<string,z.ZodRawShape>={
 workspace:{},open_workspace:{code,cafe_name:text,outlet_name:text,mode,rate},accept_invite:{p_code:code},team:{c},
 invite_staff:{p_cafe:c,p_outlet:o,p_email:email},revoke_staff:{p_cafe:c,p_user:id},
 manage_team:{c,op:z.enum(['assign','cancel_invite','add_outlet','edit_outlet']),target:id.nullish(),assignments:z.array(id).max(100).nullish(),outlet_name:text.nullish(),mode:mode.nullish(),enabled:z.boolean().optional()},
 set_earn_rate:{p_cafe:c,p_rate:rate},reward:{c,op:z.enum(['save','pause','resume','activate']),target:id.nullish(),item_name:text.nullish(),serving:text.max(30).nullish(),price:z.int().min(1).max(1000000).nullish(),min_paise:amount.nullish()},
 find_loyalty_customer:phone,register_loyalty_customer:{...phone,p_name:text,email_address:email.nullish(),agree:z.literal(true)},issue_link:{c,customer,email_address:email,evidence:reason},link_customer:{code},
 request_reward:{c,o,customer,amount,req,rule,version:id,original:id.nullish()},
 claim:{claim,op:z.enum(['status','approve','decline','cancel','release']),reason:reason.nullish()},
 portal:{c},recovery:{c},record_loyalty_sale:{c,o,customer,req,amount,rule,receipt_no:text.max(64),claim:claim.nullish(),series:text.max(20).nullish(),business_day:day.nullish()},
 checkout_claim:{c,o,req},result:{c,req},correct:{c,sale,reason,req,customer,claim:claim.nullish()},reverse_loyalty_sale:{c,sale,reason,req},
 overview:{c,o:o.nullable(),day},history:{c,o:o.nullish(),start_day:day.nullish(),end_day:day.nullish(),search,filter_status:text.nullish(),customer:customer.nullish(),sale:sale.nullish(),page_no},
 my_history:{c,page_no},directory:{c,search,page_no},audit:{c,page_no},privacy:{c,op:z.enum(['access','erasure','correction','withdraw'])},cases:{c},
 close_case:{c,case_id:id,reason,corrected_name:text.nullish()},export:{c,customer}
};
export function operation(input:unknown){
 const parsed=z.object({op:z.string().regex(/^cafe_[a-z_]+$/),params:z.unknown()}).safeParse(input);
 if(!parsed.success)return null;
 const {op,params}=parsed.data;const key=op.slice(5);
 if(!Object.hasOwn(operations,key))return null;
 const args=z.strictObject(operations[key]).safeParse(params);
 return args.success?{op,params:args.data}:null;
}
