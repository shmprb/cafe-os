import {checkLocal} from "../../scripts/private.mjs";
import {expect} from "@playwright/test";

const used=new Set<string>();
export async function localCode(email:string,subject:string){
 let code="";
 const {mail:inbox}=checkLocal();
 await expect.poll(async()=>{
  const res=await fetch(inbox+"/api/v1/messages");
  if(!res.ok)return false;
  const {messages}=await res.json();
  interface Message { ID:string; Subject:string; To:{Address:string}[] }
  const mail=(messages as Message[]).find(m=>!used.has(m.ID)&&m.Subject.includes(subject)&&m.To.some(t=>t.Address===email));
  if(!mail)return false;
  const detail=await fetch(inbox+"/api/v1/message/"+encodeURIComponent(mail.ID));
  if(!detail.ok)return false;
  const {HTML,Text}=await detail.json();
  // Only what a person reads: a colour such as #111113 inside a tag is six digits too.
  code=((HTML||Text) as string).replace(/<[^>]*>/g," ").match(/\b\d{6}\b/)?.[0]??"";
  if(code)used.add(mail.ID);
  return Boolean(code);
 }).toBe(true);
 return code;
}
