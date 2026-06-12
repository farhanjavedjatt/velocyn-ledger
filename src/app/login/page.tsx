import { redirect } from "next/navigation";
import { currentMember, needsFirstRunSetup } from "@/lib/auth";
import { getDb } from "@/lib/db";
import LoginClient from "@/components/LoginClient";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  const me = await currentMember();
  if (me) redirect("/");

  let setupFor: string | null = null;
  if (needsFirstRunSetup()) {
    const admin = getDb()
      .prepare("SELECT name FROM members WHERE role = 'admin' ORDER BY id LIMIT 1")
      .get() as { name: string } | undefined;
    setupFor = admin?.name ?? null;
  }

  return <LoginClient setupFor={setupFor} />;
}
