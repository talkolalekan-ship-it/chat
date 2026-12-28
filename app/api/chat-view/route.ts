import { readChatView } from "@/app/actions/chat";
export const runtime="nodejs";
export const dynamic="force-dynamic";
const privateHeaders={"Cache-Control":"private, no-store, max-age=0"};
function json(data:unknown,status=200){return Response.json(data,{status,headers:privateHeaders});}
export async function POST(request:Request){
  // Same-origin JSON only; a cross-site request must never mark messages read.
  const origin=request.headers.get("origin");
  if(request.headers.get("sec-fetch-site")==="cross-site"||(origin&&origin!==new URL(request.url).origin))return json({error:"Forbidden"},403);
  if(!request.headers.get("content-type")?.includes("application/json"))return json({error:"Invalid request"},400);
  try {
    const input=await request.json();
    if(!input||typeof input.accountId!=="string"||typeof input.view!=="string"||!["inbox","direct","group","peer","ack"].includes(input.view))return json({error:"Invalid request"},400);
    if(input.beforeId!==undefined&&(!Number.isInteger(input.beforeId)||input.beforeId<1||input.beforeId>2147483647))return json({error:"Invalid cursor"},400);
    return json(await readChatView(input));
  }catch(error){
    if(error instanceof Error&&error.message==="Please sign in to continue.")return json({error:"Sign in again"},401);
    if(error instanceof Error&&error.message==="Invalid conversation request.")return json({error:"Invalid request"},400);
    return json({error:"Could not load chat. Try again."},503);
  }
}
