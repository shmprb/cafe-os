import {NextRequest} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {operation} from "@/lib/validation/operations";
import {founderSite, operationAllowed} from "@/lib/site";
const failures:Record<string,string>={
 QUOTE_CHANGED:"The rules changed. Review the purchase again before saving.",
 DUPLICATE_RECEIPT:"This receipt has already been recorded. Check Transactions before continuing.",
 REQUEST_CONFLICT:"This submission was already used with different details.",
 INSUFFICIENT_POINTS:"There are not enough available points.",
 MINIMUM_SPEND_NOT_MET:"The eligible subtotal is below the minimum spend.",
 APPROVAL_REQUIRED:"Customer approval is required for this reward."
};
function reply(payload:unknown,status=200){return Response.json(payload,{status,headers:{"Cache-Control":"private, no-store"}})}
function safeCode(value:unknown){return typeof value==="string"&&/^[A-Za-z0-9_]{1,64}$/.test(value)?value:"UNKNOWN"}
export async function POST(request:NextRequest){
 const origin=request.headers.get('origin')
 const expected=process.env.CAFE_ORIGIN || request.nextUrl.protocol+"//"+request.headers.get("host")
 if(!origin||origin!==expected||!request.headers.get('content-type')?.startsWith('application/json'))return reply({error:'Request refused.',code:'ORIGIN_REFUSED'},403);
 if(Number(request.headers.get('content-length'))>16384)return reply({error:'Request too large.',code:'REQUEST_TOO_LARGE'},413);
 const input=operation(await request.json().catch(()=>null));
 if(!input)return reply({error:'Check the required fields and try again.',code:'INVALID_REQUEST'},400);
 if(!operationAllowed(input.op,founderSite()))return reply({error:'Not found'},404);
 const db=await createClient()
 const {data:session}=await db.auth.getClaims()
 if(!session?.claims)return reply({error:"Your session ended. Sign in again.",code:'SESSION_ENDED'},401)
 const {data,error}=await db.rpc(input.op,input.params)
 if(error){
 const allowed=['42501','P0001'].includes(error.code);
 const message = failures[error.message] || (error.message==='MFA_REQUIRED'?'MFA_REQUIRED':error.code==='42501'?'You no longer have access. Sign in again.':allowed?error.message:error.code==='23505'?'A matching entry already exists. Check the current status.':'Unable to complete this request. Check the details and try again.')
 const code = failures[error.message]?error.message:error.message==='MFA_REQUIRED'?'MFA_REQUIRED':error.code==='42501'?'42501':error.code==='23505'?'23505':safeCode(error.code)
 if(!allowed && error.code!=='23505')console.error('Café operation failed',input.op,error.code,input.params.req??'-')
 return reply({error:message,code},error.code==='42501'?403:409)
 }
 return reply({data:data??null})
}
