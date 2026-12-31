import {checkLocal} from "../../scripts/private.mjs";
import {localCode} from "./mail";
import {test,expect} from "@playwright/test";
import {createHmac,randomUUID} from "node:crypto";
import pg from "pg";

function totp(key:string){
 const alphabet="ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"
 let bits=0,buffer=0
 const bytes:number[]=[]
 for(const digit of key.toUpperCase().replace(/\s|=/g,"")){
  buffer=(buffer<<5)|alphabet.indexOf(digit)
  bits+=5
  if(bits>=8){bits-=8;bytes.push((buffer>>bits)&255)}
 }
 const counter=Buffer.alloc(8)
 counter.writeBigUInt64BE(BigInt(Math.floor(Date.now()/30000)))
 const hash=createHmac('sha1',Buffer.from(bytes)).update(counter).digest()
 return String((hash.readUInt32BE(hash[19]&15)&0x7fffffff)%1000000).padStart(6,'0')
}

test("self-service owner verifies email, enrols authenticator and activates loyalty",async({page,baseURL})=>{
 expect(new URL(baseURL!).hostname).toBe('127.0.0.1')
 const user="cafe-test-"+randomUUID().slice(0,8)
 const email=user+"@example.test"
 const errors:string[]=[]
 page.on("pageerror",error=>errors.push(error.name))
 await page.goto("/auth/sign-up?kind=owner")
 await expect(page.getByRole("heading",{name:"Create your account",exact:true})).toBeVisible()
 await expect(page.locator('form')).toHaveAttribute('method',/post/i)
 await expect(page.getByRole('radiogroup',{name:'Account type'}).getByLabel('Owner')).toBeChecked()
 await expect(page.getByLabel('Invitation code')).toHaveCount(0)
 await page.getByLabel('Full name').fill("  Test Owner  ")
 await page.getByLabel('Email address',{exact:true}).fill(email)
 await page.getByLabel('Mobile number').fill("90000 00100")
 await expect(page.getByRole("combobox",{name:"Country code"})).toHaveText("+91")
 await page.locator("input[name=password]:visible").fill("LocalCafeDemo26!")
 await page.getByRole('button',{name:'Email me a code',exact:true}).click()
 await expect(page.getByLabel('Invitation code')).toHaveCount(0)
 await expect(page.getByRole('heading',{name:'Check your email'})).toBeVisible()
 const metadata = new pg.Client({...checkLocal().database,database:"postgres"})
 await metadata.connect()
 try {
   const {rows:[account]} = await metadata.query("select raw_user_meta_data->>'full_name' as full_name, raw_user_meta_data->>'mobile' as mobile from auth.users where email=$1",[email])
   expect(account).toEqual({ full_name: "Test Owner", mobile: "+919000000100" })
 } finally {
   await metadata.end()
 }
 await page.getByLabel('6-digit code').fill(await localCode(email,"Confirm"))
 await page.getByRole('button',{name:'Verify email code'}).click()
 await page.getByRole('link',{name:/Continue to two-step verification/}).click()
 await page.getByRole('button',{name:'Set up authenticator'}).click()
 await expect(page.getByAltText('Authenticator setup QR code')).toBeVisible()
 await expect.poll(async()=>page.getByAltText('Authenticator setup QR code').evaluate(el=>(el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0)
 await page.getByText('Show manual setup key').click()
 const secret=(await page.locator('code').textContent())!.trim()
 await page.getByLabel('Authenticator code').fill(totp(secret))
 await page.getByRole('button',{name:'Verify code'}).click()
 await expect(page.getByLabel("Invitation code")).toBeHidden()
 await page.getByLabel('Restaurant name').fill("Test Café "+user.slice(-8))
 await page.getByLabel('First outlet name').fill("Test Outlet")
 await page.getByRole('button',{name:'Continue',exact:true}).click()
 await page.getByRole('button',{name:'Save workspace'}).click()
 const upload = page.getByLabel("Upload menu", {exact:true})
 await expect(upload).toBeVisible()
 await expect(page.getByLabel(/Menu items and prices/)).toHaveCount(0)
 const review = page.getByRole('button',{name:'Review menu'})
 await expect(review).toBeDisabled()
 const image = {name:"menu.png",mimeType:"image/png",buffer:await page.screenshot()}
 await upload.setInputFiles(image)
 await expect(page.getByAltText("Your menu photo")).toBeVisible()
 await page.getByRole("button",{name:"Remove photo"}).click()
 await expect(review).toBeDisabled()
 await upload.setInputFiles(image)
 await page.getByRole('button',{name:'Review menu'}).click()
 await page.getByRole('button',{name:'Activate loyalty'}).click()
 await expect(page).toHaveURL(/\/protected\/owner\/rewards$/)
 await page.getByRole('button',{name:'Add reward'}).click()
 await expect(page.getByAltText("Uploaded menu")).toBeVisible()
 await page.getByLabel("Item from your menu photo").fill("Coconut cookie")
 await page.getByLabel('Size or portion').fill("One")
 await page.getByLabel('Cost in points').fill("250")
 await page.getByLabel('Minimum bill before GST').fill("150")
 await page.getByRole('button',{name:'Save reward'}).click()
 await expect(page.getByText("Reward added.")).toBeVisible()
 await page.getByRole('link',{name:'Overview',exact:true}).click()
 await expect(page).toHaveURL(/\/protected\/owner$/)
 await expect(page.getByRole('link',{name:'Overview',exact:true})).toHaveAttribute('aria-current','page')
 await expect(page.getByRole('heading',{name:'Latest sales'})).toBeVisible()
 const current = "LocalCafeDemo26!";
 const changed = "Test-"+randomUUID();
 const login = async (password:string)=>{
   await page.getByRole("textbox",{name:"Email address"}).fill(email);
   await page.locator("input[name=password]:visible").fill(password);
   await page.getByRole("button",{name:"Sign in",exact:true}).click();
 };
 const verify = async ()=>{
   await expect(page.getByLabel("Authenticator code")).toBeVisible();
   await page.getByLabel("Authenticator code").fill(totp(secret));
   await page.getByRole("button",{name:"Verify code"}).click();
 };
 for(const [index,password] of [changed,current].entries()){
   if(index===0){
     await page.goto("/protected/owner/settings");
     await page.getByRole("link",{name:"Reset password"}).click();
   }else{
     await page.context().clearCookies();
     await page.goto("/auth/login");
     await page.getByRole("link",{name:"Forgot password?"}).click();
   }
   await expect(page).toHaveURL(/\/auth\/forgot-password$/);
   await expect(page.getByRole("heading",{name:"Reset your password"})).toBeVisible();
   await expect(page.getByRole("button",{name:"Email me a code"})).toBeEnabled();
   await page.getByRole("textbox",{name:"Email address"}).fill(email);
   await page.getByRole("button",{name:"Email me a code"}).click();
   await expect(page.getByRole("heading",{name:"Check your email"})).toBeVisible();
   await page.getByLabel("6-digit code").fill(await localCode(email,"Recover"));
   await page.getByRole("button",{name:"Verify email code"}).click();
   await expect(page.getByLabel("Authenticator code")).toBeVisible();
   await expect(page.locator("input[name=password]:visible")).toHaveCount(0);
   await page.getByLabel("Authenticator code").fill(totp(secret)==="000000"?"111111":"000000");
   await page.getByRole("button",{name:"Verify code"}).click();
   await expect(page.getByRole("alert").filter({hasText:"authenticator code is wrong"})).toBeVisible();
   await verify();
   await page.locator("input[name=password]:visible").fill(password);
   await page.getByRole("button",{name:"Save password"}).click();
   await expect(page).toHaveURL(/\/protected\/owner$/);
   await page.context().clearCookies();
   const target="/protected/transactions?sale="+randomUUID()+"&claim="+randomUUID();
   await page.goto(target);
   await login(index===0?current:changed);
   await expect(page.getByRole("alert").filter({hasText:/password/i})).toBeVisible();
   await login(password);
   await verify();
   await expect(page).toHaveURL(new URL(target,baseURL).href);
 }
 expect(errors).toEqual([])
})
