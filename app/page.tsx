import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import ChatHome from "@/components/chat-home";
export default async function Home() {
  const session=await auth.api.getSession({headers:await headers()});
  if(!session?.user) redirect("/sign-in");
  return <ChatHome key={session.user.id} me={{id:session.user.id,name:session.user.name,email:session.user.email}} />;
}