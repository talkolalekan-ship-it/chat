import { createHash } from "node:crypto";
import { auth } from "@/lib/auth";
import { attachmentFilePolicy } from "@/lib/attachment-policy";
export const runtime = "nodejs";
const mimeKinds:Record<string,string>={image:"image",video:"video",audio:"video",application:"raw"};
export async function POST(request:Request){
 const session=await auth.api.getSession({headers:request.headers});
 if(!session?.user)return Response.json({error:"Unauthorized"},{status:401});
 const cloudName=process.env.CLOUDINARY_CLOUD_NAME,apiKey=process.env.CLOUDINARY_API_KEY,apiSecret=process.env.CLOUDINARY_API_SECRET;
 if(!cloudName||!apiKey||!apiSecret)return Response.json({error:"Media storage is not configured."},{status:503});
 const body=await request.json().catch(()=>null);
 const mime=typeof body?.mimeType==="string"?body.mimeType:"";
 // New chat clients explicitly opt into a format-constrained signature. Preserve the
 // legacy media-only signature for active old tabs, Status and profile uploads.
 if(body?.purpose==="attachment"){
  const policy=attachmentFilePolicy(mime,body.name,body.size);
  if(!policy)return Response.json({error:"Choose a supported photo, video, audio or document under 25 MB."},{status:400});
  const timestamp=Math.floor(Date.now()/1000),folder="chat-uploads";
  const signature=createHash("sha1").update(`allowed_formats=${policy.allowedFormats}&folder=${folder}&timestamp=${timestamp}${apiSecret}`).digest("hex");
  return Response.json({cloudName,apiKey,timestamp,folder,signature,resourceType:policy.resourceType,allowedFormats:policy.allowedFormats});
 }
 const kind=mime.split("/")[0];
 const resourceType=mimeKinds[kind];
 if(!resourceType || !(mime.startsWith("image/")||mime.startsWith("video/")||mime.startsWith("audio/")||mime==="application/pdf"))return Response.json({error:"This file type is not supported."},{status:400});
 const timestamp=Math.floor(Date.now()/1000);
 const folder="chat-uploads";
 const signature=createHash("sha1").update(`folder=${folder}&timestamp=${timestamp}${apiSecret}`).digest("hex");
 return Response.json({cloudName,apiKey,timestamp,folder,signature,resourceType});
}
