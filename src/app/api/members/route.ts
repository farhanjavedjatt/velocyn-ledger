import { NextResponse } from "next/server";
import { getDb } from "@/lib/db";

export const runtime = "nodejs";

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const name = String(body?.name || "").trim();
  if (!name) return NextResponse.json({ error: "Name is required." }, { status: 400 });

  const db = getDb();
  const dup = db.prepare("SELECT id FROM members WHERE name = ? COLLATE NOCASE").get(name);
  if (dup) return NextResponse.json({ error: "That name is already on the team." }, { status: 409 });

  const id = Number(db.prepare("INSERT INTO members (name) VALUES (?)").run(name).lastInsertRowid);
  return NextResponse.json({ id }, { status: 201 });
}
