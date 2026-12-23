import { randomUUID, randomInt } from "node:crypto";
import { Client } from "pg";
import { checkLocal } from "../../scripts/private.mjs";
import { localAdmin } from "../../scripts/local-admin.mjs";
import { seedLoyalty } from "../../scripts/loyalty-demo.mjs";

export async function buyer(ownCafe = false) {
  const stack = checkLocal();
  const account = "test-" + randomUUID().slice(0, 12);
  const phone = "+919" + randomInt(100000000, 1000000000);
  const name = "Buyer " + account.slice(5);
  const { data, error } = await localAdmin(stack).auth.admin.createUser({
    email: account + "@cornercup.example.com",
    password: "LocalCafeDemo26!",
    email_confirm: true,
  });
  if (error) throw error;
  const db = new Client({ ...stack.database, database: "postgres" });
  await db.connect();
  try {
    const staffEmail = "staff-" + account + "@example.test";
    let staff;
    if (ownCafe) {
      const created = await localAdmin(stack).auth.admin.createUser({
        email: staffEmail,
        password: "LocalCafeDemo26!",
        email_confirm: true,
      });
      if (created.error) throw created.error;
      staff = { organisation_id: randomUUID(), outlet_id: randomUUID(), user_id: created.data.user.id };
      await db.query("insert into public.organisations(id,name) values($1,$2)", [
        staff.organisation_id,
        "Test " + account,
      ]);
      await db.query("insert into public.outlets(id,organisation_id,name) values($1,$2,'Test counter')", [
        staff.outlet_id,
        staff.organisation_id,
      ]);
      await db.query(
        "insert into public.organisation_memberships(organisation_id,user_id,role) values($1,$2,'staff')",
        [staff.organisation_id, staff.user_id],
      );
      await db.query("insert into public.outlet_assignments(organisation_id,outlet_id,user_id) values($1,$2,$3)", [
        staff.organisation_id,
        staff.outlet_id,
        staff.user_id,
      ]);
    } else
      staff = (
        await db.query(
          "select a.organisation_id,a.outlet_id,a.user_id from public.outlet_assignments a join auth.users u on u.id=a.user_id where u.email='staff@cornercup.example.com' and a.outlet_id='69a94881-6e4f-4dd7-9034-54f8b0833b40'",
        )
      ).rows[0];
    const {
      rows: [person],
    } = await db.query(
      "insert into public.customers(organisation_id,registration_outlet_id,display_name) values($1,$2,$3) returning *",
      [staff.organisation_id, staff.outlet_id, name],
    );
    await seedLoyalty([person], data.user.id, staff.user_id, stack.database, {
      phone,
      receipt: "START-" + account,
    });
    return {
      account,
      phone,
      name,
      id: person.id,
      cafe: staff.organisation_id,
      staffId: staff.user_id,
      staffEmail: ownCafe ? staffEmail : "staff@cornercup.example.com",
    };
  } finally {
    await db.end();
  }
}
