import { notFound } from "next/navigation";
import { connection } from "next/server";
import { founderSite } from "../site";
import { createClient } from "./server";

export async function createFounderClient() {
  await connection();
  if (!founderSite()) notFound();
  return createClient();
}
