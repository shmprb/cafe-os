"use client"
export default function WorkspaceError({reset}:{reset:()=>void}){
 return <section className="panel stack" role="alert"><h1 className="panel-heading">We couldn’t load your café</h1><p>Check your connection and reopen this screen. If you were saving a bill, check its receipt in Transactions before retrying.</p><button className="button justify-self-start" onClick={reset}>Reload workspace</button></section>
}
