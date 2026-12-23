import {headers} from "next/headers"
import {authDestination} from "@/components/auth/destinations"
import 'server-only'
import {redirect} from 'next/navigation'
import {cache} from 'react'
import type {Workspace} from './api'
import {createClient} from './supabase/server'
export const loadWorkspace=cache(async ():Promise<Workspace>=>{
 const db=await createClient()
 const {data,error}=await db.rpc('cafe_workspace')
 if(error?.code==='42501' || error?.code==='PGRST301')redirect('/auth/login')
 if(error||!data)throw Error('Unable to load your café. Please reconnect and try again.')
 const workspace=data as Workspace
 if(workspace.cafe?.role==="owner" && workspace.aal!=="aal2"){
   const next=authDestination((await headers()).get("x-cafe-path"),"")
   if(next.startsWith("/protected"))redirect("/auth/mfa?next="+encodeURIComponent(next))
 }
 return workspace
})
