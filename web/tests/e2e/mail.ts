import {expect} from "@playwright/test";

export async function localCode(email:string,subject:string){
 let code="";
 await expect.poll(async()=>{
  const res=await fetch("http://127.0.0.1:54324/api/v1/messages");
  if(!res.ok)return false;
  const {messages}=await res.json();
  interface Message { ID:string; Subject:string; To:{Address:string}[] }
  const mail=(messages as Message[]).find(m=>m.Subject.includes(subject)&&m.To.some(t=>t.Address===email));
  if(!mail)return false;
  const detail=await fetch("http://127.0.0.1:54324/api/v1/message/"+encodeURIComponent(mail.ID));
  if(!detail.ok)return false;
  const {HTML,Text}=await detail.json();
  code=((HTML||Text) as string).match(/\b\d{6}\b/)?.[0]??"";
  return Boolean(code);
 }).toBe(true);
 return code;
}
