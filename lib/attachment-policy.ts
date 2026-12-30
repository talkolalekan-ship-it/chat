// Chat attachment policy shared by the picker, upload authorization and message metadata.
// Archive files are not offered for new uploads: free Cloudinary delivery can block them.
// Existing attachments remain readable by the existing viewer.
const FORMAT = {
  'image/jpeg':['image','jpg,jpeg'], 'image/png':['image','png'],
  'image/webp':['image','webp'],'image/gif':['image','gif'],
  'video/mp4':['video','mp4,m4v'],'video/webm':['video','webm'],'video/quicktime':['video','mov'],
  'audio/mpeg':['video','mp3'],'audio/mp4':['video','m4a,mp4'],'audio/webm':['video','webm'],
  'audio/ogg':['video','ogg,oga,opus'],
  'application/pdf':['raw','pdf'],
  'application/msword':['raw','doc'],
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document':['raw','docx'],
  'application/vnd.ms-excel':['raw','xls'],
  'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet':['raw','xlsx'],
  'application/vnd.ms-powerpoint':['raw','ppt'],
  'application/vnd.openxmlformats-officedocument.presentationml.presentation':['raw','pptx'],
  'text/plain':['raw','txt'],'text/csv':['raw','csv'],
} as const;
export const MAX_ATTACHMENT_BYTES=25*1024*1024;
export const ATTACHMENT_ACCEPT=Object.entries(FORMAT).flatMap(([mime,[,ext]])=>[mime,...ext.split(',').map(x=>'.'+x)]).join(',');
export const PHOTO_ACCEPT='image/jpeg,image/png,image/webp,image/gif,.jpg,.jpeg,.png,.webp,.gif';
export function attachmentUploadPolicy(mime:unknown){
 if(typeof mime!=='string')return null;
 const normalized=mime.toLowerCase().split(';')[0].trim();
 if(!Object.hasOwn(FORMAT,normalized))return null;
 const [resourceType,allowedFormats]=FORMAT[normalized as keyof typeof FORMAT];
 return {mimeType:normalized,resourceType,allowedFormats};
}
export function attachmentFilePolicy(mime:unknown,filename:unknown,size:unknown){
 const direct=attachmentUploadPolicy(mime);
 if(!Number.isInteger(size)||Number(size)<1||Number(size)>MAX_ATTACHMENT_BYTES)return null;
 const ext=typeof filename==='string'?filename.toLowerCase().match(/\.([a-z0-9]+)$/)?.[1]:undefined;
 // Some OS pickers report no MIME. Never reinterpret a known, unsupported MIME type.
 if(direct){if(ext&&!direct.allowedFormats.split(',').includes(ext))return null;return direct;}
 if(mime!==''&&mime!=='application/octet-stream')return null;
 if(!ext)return null;
 const guess=Object.entries(FORMAT).find(([, [,formats]])=>formats.split(',').includes(ext));
 return guess?attachmentUploadPolicy(guess[0]):null;
}
