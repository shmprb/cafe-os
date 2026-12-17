"use client"
export default function PortalError({reset}:{reset:()=>void}){
 return <main className="panel stack mx-auto my-8 max-w-lg" role="alert"><h1 className="panel-heading">Your loyalty account is temporarily unavailable</h1><p>Check your internet connection. Your points are saved with the café.</p><button className="button" onClick={reset}>Try again</button></main>
}
