import { Suspense } from "react";
import { redirect } from "next/navigation";

import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Your café workspace | Café OS" };

async function CafeWorkspace() {
  const supabase = await createClient();
  const { data: session, error: sessionError } = await supabase.auth.getClaims();

  if (sessionError || !session?.claims) redirect("/auth/login");

  const [cafes, memberships, outlets, customers] = await Promise.all([
    supabase.from("organisations").select("id,name").order("name"),
    supabase.from("organisation_memberships").select("organisation_id,role"),
    supabase.from("outlets").select("id,organisation_id,name").order("name"),
    supabase.from("customers").select("id,organisation_id,registration_outlet_id,display_name").order("display_name"),
  ]);

  if (cafes.error || memberships.error || outlets.error || customers.error) {
    return <p role="alert">Could not load the café workspace. Check that local Supabase is running and reload.</p>;
  }

  if (!cafes.data.length) {
    return (
      <div>
        <h1 className="text-2xl font-semibold">Your café workspace</h1>
        <p className="mt-2 text-muted-foreground">This account has no café assignment. Sign in with one of the local demo accounts to try the workspace.</p>
      </div>
    );
  }

  const outletNames = new Map<string, string>(outlets.data.map((outlet) => [outlet.id, outlet.name]));

  return (
    <div className="space-y-8">
      {cafes.data.map((cafe) => {
        const membership = memberships.data.find((row) => row.organisation_id === cafe.id);
        const cafeOutlets = outlets.data.filter((outlet) => outlet.organisation_id === cafe.id);
        const cafeCustomers = customers.data.filter((customer) => customer.organisation_id === cafe.id);

        return (
          <section className="space-y-5" key={cafe.id}>
            <header>
              <h1 className="text-3xl font-semibold">{cafe.name}</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {membership?.role === "owner" ? "Owner access" : "Staff access"}
              </p>
            </header>
            <section className="rounded-lg border bg-card p-5">
              <h2 className="font-semibold">Outlets you can access</h2>
              {cafeOutlets.length ? (
                <ul className="mt-3 space-y-2 text-sm">
                  {cafeOutlets.map((outlet) => <li key={outlet.id}>{outlet.name}</li>)}
                </ul>
              ) : <p className="mt-2 text-sm text-muted-foreground">No outlets are assigned to you.</p>}
            </section>
            <section className="rounded-lg border bg-card p-5">
              <h2 className="font-semibold">Customer records</h2>
              {cafeCustomers.length ? (
                <ul className="mt-3 divide-y">
                  {cafeCustomers.map((customer) => (
                    <li className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-3 text-sm" key={customer.id}>
                      <span>{customer.display_name}</span>
                      <span className="text-muted-foreground">{outletNames.get(customer.registration_outlet_id)}</span>
                    </li>
                  ))}
                </ul>
              ) : <p className="mt-2 text-sm text-muted-foreground">No customer records are available yet.</p>}
            </section>
          </section>
        );
      })}
    </div>
  );
}

export default function ProtectedPage() {
  return (
    <Suspense fallback={<p role="status" className="text-sm text-muted-foreground">Loading your café workspace…</p>}>
      <CafeWorkspace />
    </Suspense>
  );
}

