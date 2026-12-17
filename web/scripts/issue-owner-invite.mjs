import {createClient} from '@supabase/supabase-js'
import {z} from 'zod'
import {localAdmin} from './local-admin.mjs'
const email=z.email().parse(process.argv[2])
const hosted=process.argv.includes('--hosted')
const client=hosted?createClient(process.env.CAFE_OPERATOR_URL,process.env.CAFE_OPERATOR_KEY,{auth:{persistSession:false,autoRefreshToken:false}}):localAdmin()
const {data,error}=await client.rpc('cafe_issue_owner_invite',{email_address:email})
if(error)throw Error('Invitation failed. Check the operator connection and migrations.')
console.log('Private owner invitation code, valid for 48 hours. Share directly with the invited owner only.')
console.log(data)
