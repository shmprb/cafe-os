import {createClient} from "@/lib/supabase/server";
import {whoIs} from "@/lib/supabase/who";
import {explain} from "@/lib/failures";
import {operation} from "@/lib/validation/operations";
import {readJson} from "@/lib/request";
import {customerSite, founderSite, operationAllowed} from "@/lib/site";
const refused={ORIGIN_REFUSED:"Request refused.",REQUEST_TOO_LARGE:"Request too large.",INVALID_REQUEST:"Check the required fields and try again."};
function reply(payload:unknown,status=200){return Response.json(payload,{status,headers:{"Cache-Control":"private, no-store"}})}
export async function POST(request:Request){
 const sent=await readJson(request, 2 * 1024 * 1024)
 if(!("body" in sent))return reply({error:refused[sent.code],code:sent.code},sent.status)
 const input=operation(sent.body)
 if(!input)return reply({error:refused.INVALID_REQUEST,code:'INVALID_REQUEST'},400);
 if(input.op!=="cafe_setup_menu" && sent.size>16384)return reply({error:refused.REQUEST_TOO_LARGE,code:"REQUEST_TOO_LARGE"},413);
 if(!operationAllowed(input.op,founderSite(),customerSite(),Reflect.get(input.params,"op")))return reply({error:'Not found'},404);
 const db=await createClient()
 const who=await whoIs(db)
 if(who==='unreachable')return reply({error:"Sign-in is not answering right now, and nothing was changed. Try again in a moment.",code:'NOT_SAVED'},503)
 if(!who)return reply({error:"Your session ended. Sign in again.",code:'SESSION_ENDED'},401)
 const {data,error}=await db.rpc(input.op,input.params)
 if(error){
 const {status,...told}=explain(error)
 if(status===503)console.error('Café operation failed',input.op,error.code||'no answer',input.params.req??input.params.p_req??'-')
 return reply(told,status)
 }
 return reply({data:data??null})
}
