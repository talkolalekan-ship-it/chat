import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import SettingsClient from "@/components/settings-client";
export default async function SettingsPage(){
 const session=await auth.api.getSession({headers:await headers()});
 if(!session?.user)redirect("/sign-in");
 return <SettingsClient key={session.user.id} initial={{id:session.user.id,name:session.user.name,email:session.user.email}}/>;
}
