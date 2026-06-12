import { redirect } from "next/navigation";
import { currentMember } from "@/lib/auth";
import App from "@/components/App";

export const dynamic = "force-dynamic";

export default async function Home() {
  const me = await currentMember();
  if (!me) redirect("/login");
  return (
    <App
      initialMe={{ id: me.id, name: me.name, role: me.role, avatar_hue: me.avatar_hue ?? 0 }}
    />
  );
}
