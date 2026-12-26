import {NextRequest} from "next/server";
import {createClient} from "@/lib/supabase/server";
import {parseEnquiryInput} from "@/lib/validation/operations";
const reject=(status:number)=>Response.json({error:"Unable to save this request."},{status});
export async function POST(request:NextRequest){
 const origin=process.env.CAFE_ORIGIN||request.nextUrl.protocol+"//"+request.headers.get("host");
 if(request.headers.get("origin")!==origin||request.headers.get("content-type")?.split(";")[0]!=="application/json")return reject(403);
 if(!request.body||Number(request.headers.get("content-length"))>12000)return reject(413);
 const reader=request.body.getReader(),bytes=new Uint8Array(12000);let used=0;
 try{
 while(true){
 const {done,value}=await reader.read();if(done)break;
 if(used+value.length>bytes.length){await reader.cancel();return reject(413)}
 bytes.set(value,used);used+=value.length
 }
 const parsed=parseEnquiryInput(JSON.parse(new TextDecoder().decode(bytes.subarray(0,used))));
 if(!parsed.ok)return reject(400);
 const v=parsed.value;
 const db=await createClient();
 const {error}=await db.rpc('cafe_submit_enquiry',{p_name:v.name,p_email:v.email,p_phone:v.phone,p_cafe_name:v.cafe_name,p_message:v.message,p_topic:v.topic});
 if(error)return reject(error.message==="RATE_LIMITED"?429:503);
 return Response.json({ok:true},{headers:{"Cache-Control":"no-store"}});
 }catch(e){return reject(e instanceof SyntaxError?400:503)}
}
