import { NextResponse } from "next/server";
import { getSummary } from "@/lib/data";
import { requireMember } from "@/lib/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const me = await requireMember();
  if (me instanceof NextResponse) return me;
  try {
    const summary = await getSummary(me);
    return NextResponse.json(summary);
  } catch (e) {
    console.error(e);
    return NextResponse.json({ error: "Could not load the ledger." }, { status: 500 });
  }
}
