// Query and company names are untrusted. Render only through textContent.
export function page(path: string) {
  const nonce = crypto.randomUUID();
  return new Response(`<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width"><title>Stockroom sign-in</title>
<h1>Stockroom demo</h1><p>Use fictional data and a unique demo password.</p>
<p id="info"></p><main></main><p role="alert"></p>
<script nonce="${nonce}">
const main=document.querySelector("main"), info=document.querySelector("#info");
const query=location.search.slice(1), params=new URLSearchParams(query);
const fail=()=>document.querySelector("[role=alert]").textContent="Could not continue. Check your details or reconnect from the client.";
async function api(path,body){
  const res=await fetch("/api/auth/"+path,body?{method:"POST",headers:{"content-type":"application/json"},body:JSON.stringify(body)}:{});
  if(!res.ok) throw Error();
  return res.json();
}
function proceed(data){
  const url=new URL(data.url || data.redirect_uri || data.redirectURI,location.origin);
  if(!data.url && !data.redirect_uri && !data.redirectURI) throw Error();
  if(url.protocol!=="https:" && !["127.0.0.1","localhost"].includes(url.hostname)) throw Error();
  location.assign(url.href);
}
function button(label,run){
  const b=document.createElement("button"); b.textContent=label;
  b.onclick=()=>run().catch(fail); main.append(b);
}
if(location.pathname==="/login"){
  main.innerHTML='<label>Email <input type=email></label><label>Password <input type=password minlength=12></label>';
  const [email,password]=main.querySelectorAll("input");
  for(const action of ["sign-in","sign-up"]) button(action,async()=>{
    const data=await api(action+"/email",{email:email.value,password:password.value,name:"Demo user",oauth_query:query});
    if(data.url) proceed(data);
    else proceed(await api("oauth2/continue",{login:true,oauth_query:query}));
  });
}else if(location.pathname==="/company"){
  info.textContent="Choose the company to connect";
  api("organization/list").then(list=>list.forEach(org=>button(org.name,async()=>{
    await api("organization/set-active",{organizationId:org.id});
    proceed(await api("oauth2/continue",{postLogin:true,oauth_query:query}));
  }))).catch(fail);
}else{
  info.textContent="Allow "+params.get("client_id")+" to use Stockroom tools for the selected company? Scopes: "+params.get("scope");
  for(const accept of [true,false])button(accept?"Allow":"Deny",async()=>proceed(await api("oauth2/consent",{accept,oauth_query:query})));
}
</script></html>`, { headers: {
    "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store",
    "Referrer-Policy": "no-referrer",
    "Content-Security-Policy": "default-src 'none'; frame-ancestors 'none'; connect-src 'self'; script-src 'nonce-" + nonce + "'",
  } });
}
