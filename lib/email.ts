type OutgoingEmail={to:string;subject:string;html:string};
export async function sendAppEmail({to,subject,html}:OutgoingEmail){
 const key=process.env.RESEND_API_KEY;
 const from=process.env.RESEND_FROM_EMAIL;
 if(!key||!from) throw new Error("Email delivery is not configured. Set RESEND_API_KEY and RESEND_FROM_EMAIL.");
 const response=await fetch("https://api.resend.com/emails",{method:"POST",headers:{"Authorization":`Bearer ${key}`,"Content-Type":"application/json"},body:JSON.stringify({from,to,subject,html})});
 if(!response.ok) throw new Error("Email provider rejected the message.");
}