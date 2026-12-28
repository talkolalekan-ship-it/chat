/** Treat messages as untrusted data. Match server-side Cloudinary-host policy. */
export function attachmentUrl(raw) {
  try {
    const u=new URL(raw);
    return u.protocol==="https:"&&u.hostname==="res.cloudinary.com"&&!u.username&&!u.password&&!u.port ? u.href : null;
  }catch{return null}
}
export function attachmentKind(mime) {
  const t=(typeof mime==="string"?mime:"").toLowerCase().split(";")[0].trim();
  if(["image/jpeg","image/png","image/webp","image/gif"].includes(t))return "image";
  if(["video/mp4","video/webm","video/quicktime"].includes(t))return "video";
  if(["audio/mpeg","audio/mp4","audio/webm","audio/ogg"].includes(t))return "audio";
  if(t==="application/pdf")return "pdf";
  if(["text/plain","text/csv"].includes(t))return "text";
  return "file";
}
/** Keep previews small, stream rather than materialize an unbounded response. */
export async function readTextPreview(response, maxBytes=256*1024) {
  if(!response.ok)throw new Error("Preview unavailable");
  const mime=(response.headers.get("content-type")||"").toLowerCase().split(";")[0].trim();
  if(!["text/plain","text/csv","application/octet-stream","application/csv"].includes(mime))throw new Error("Preview unavailable");
  const contentLength=Number(response.headers.get("content-length")||0);
  if(contentLength>maxBytes||!response.body)throw new Error("File too large to preview");
  const reader=response.body.getReader(); const decoder=new TextDecoder();let bytes=0;let text="";
  try {
    while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>maxBytes)throw new Error("File too large to preview");text+=decoder.decode(value,{stream:true});}
    return text+decoder.decode();
  }finally{try{await reader.cancel()}catch{}reader.releaseLock()}
}
