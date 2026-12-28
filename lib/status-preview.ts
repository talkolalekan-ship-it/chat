export type StatusVisualKind = "image" | "video" | "text";
export function statusVisualKind(mediaType?:string|null, mediaUrl?:string|null):StatusVisualKind {
 if(!mediaUrl)return "text";
 if(mediaType==="image"||mediaType?.startsWith("image/"))return "image";
 if(mediaType==="video"||mediaType?.startsWith("video/"))return "video";
 return "text";
}
/**
 * Cloudinary's standard, resized public delivery URL. Video snapshots use the
 * actual opening frame, never a stock photo. Do not derive URLs from arbitrary
 * hosts, transformed/signed asset paths, query-bearing URLs or private assets.
 */
export function statusPreviewUrl(original:string,kind:"image"|"video"):string|null{
 if(/%2e|%2f|%5c/i.test(original))return null;
 let url:URL;
 try{url=new URL(original)}catch{return null}
 if(url.origin!=="https://res.cloudinary.com"||url.username||url.password||url.search||url.hash)return null;
 const match=url.pathname.match(/^\/([a-zA-Z0-9_-]+)\/(image|video)\/upload\/(v\d+\/[a-zA-Z0-9_./%-]+)\.([a-zA-Z0-9]+)$/);
 if(!match||match[2]!==kind||match[3].split("/").some(part=>part===".."||part==="."||part===""||/%2f|%5c|%2e/i.test(part)))return null;
 // Snapshot at offset zero; small square crop saves bandwidth in the list.
 const transform=kind==="video"?"so_0,c_fill,w_160,h_160,g_center,f_jpg,q_auto":"c_fill,w_160,h_160,g_center,f_jpg,q_auto";
 url.pathname=`/${match[1]}/${kind}/upload/${transform}/${match[3]}.jpg`;
 return url.href;
}
export function statusPlaybackPercent(current:number,duration:number):number{
 return Number.isFinite(current)&&Number.isFinite(duration)&&duration>0?Math.max(0,Math.min(100,current/duration*100)):0;
}
