import { NextResponse } from "next/server";
import { getRateForDate } from "@/lib/fx";
import { requireMember } from "@/lib/auth";

export const runtime = "nodejs";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

export async function POST(req: Request) {
  const me = await requireMember();
  if (me instanceof NextResponse) return me;

  const body = await req.json().catch(() => null);
  const date = String(body?.date || "");
  if (!DATE_RE.test(date)) {
    return NextResponse.json({ error: "Date must be YYYY-MM-DD." }, { status: 400 });
  }
  const hit = await getRateForDate(date, undefined, true);
  if (!hit) {
    return NextResponse.json(
      { error: "Rate source unreachable. Try again, or set the rate manually on the expense." },
      { status: 502 }
    );
  }
  return NextResponse.json(hit);
}
