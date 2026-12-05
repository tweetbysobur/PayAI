// Dev-only: worst-case data for the plan list and receipt kit. Never ships:
// production builds return 404 for this route.
import { notFound } from "next/navigation";
import { BreakView } from "./view";

export default async function Page({ searchParams }: { searchParams: Promise<{ data?: string }> }) {
  if (process.env.NODE_ENV === "production") notFound();
  const { data } = await searchParams;
  const ds = data === "worst" || data === "long" ? data : "demo";
  return <BreakView ds={ds} />;
}
