import { NextResponse } from "next/server";
import { requireMember } from "@/lib/auth";
import { getActivity } from "@/lib/activity";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET() {
  const me = await requireMember();
  if (me instanceof NextResponse) return me;
  return NextResponse.json({ activity: getActivity(200) });
}
