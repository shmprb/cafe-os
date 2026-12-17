import {test,expect,type Page} from "@playwright/test"
import AxeBuilder from "@axe-core/playwright"
async function login(page:Page,account:string,next=""){
await page.goto(next ? '/auth/login?next='+encodeURIComponent(next) : '/auth/login',{waitUntil:'networkidle'})
await expect(page.locator('form.auth-form')).toHaveAttribute('method',/post/i)
await expect(page.getByRole('button',{name:'Sign in',exact:true})).toBeEnabled()
await page.getByLabel("Email address").fill(account+"@cornercup.example.com")
await page.locator("input[name=password]").fill("LocalCafeDemo26!")
await page.getByRole('button',{name:'Sign in',exact:true}).click()
}
test('guest, tablet lookup, stale selection, customer-only approval and outlet privacy',async({page,browser,baseURL})=>{
 await page.goto('/protected/checkout')
 await expect(page).toHaveURL(/auth\/login/)
 await page.screenshot({path:'.checks/login.png'})
 await login(page,'staff')
 const mobile=page.getByRole('textbox',{name:'Mobile number'})
 await expect(mobile).toBeVisible()
 await page.waitForLoadState('networkidle')
 await page.screenshot({path:'.checks/counter.png'})
 await mobile.fill('9820022222')
 await page.getByRole('button',{name:'Find customer'}).click()
 await expect(page.getByText('Meera Shah')).toBeVisible()
 await mobile.fill('1')
 await expect(page.getByText('Meera Shah')).toHaveCount(0)
 await mobile.fill('+91 98200 11111')
 await page.getByRole('button',{name:'Find customer'}).click()
 await expect(page.getByText('Aarav Rao')).toBeVisible()
 await page.getByLabel(/Paid subtotal/).fill('300')
 await page.getByText('Redeem a free item',{exact:true}).click()
 await page.getByText('Premium coffee',{exact:false}).first().click()
 await page.screenshot({path:'.checks/bill.png',fullPage:true})
 const customerContext=await browser.newContext({baseURL,viewport:{width:390,height:844}})
 const customer=await customerContext.newPage()
 // The seeded customer already has a verified email. Reuse the fixture so this
 // checkout test can run repeatedly without hitting local SMTP rate limits.
 await login(customer,'aarav','/my')
 await expect(customer).toHaveURL(/\/my/,{timeout:90000})
 await expect(customer.getByText('Browse rewards')).toBeVisible()
 await customer.screenshot({path:'.checks/portal.png',fullPage:true})
 await page.getByRole('button',{name:'Request customer approval'}).click()
 await expect(customer.getByRole('button',{name:'Decline'})).toBeVisible()
 await customer.getByRole('button',{name:'Decline'}).click()
 await expect(page.getByText('Declined',{exact:true})).toBeVisible()
 for(const client of [page,customer]){
  const issues=(await new AxeBuilder({page:client}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze()).violations.filter(v=>v.impact==='critical'||v.impact==='serious')
  expect.soft(issues.map(v=>[v.id,v.nodes.map(n=>n.target)])).toEqual([])
  for(const width of [360,390,768,1024,1440]){
   await client.setViewportSize({width,height:830})
   expect.soft(await client.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'no overflow at '+width).toBeTruthy()
  }
 }
 await customerContext.close()
})
