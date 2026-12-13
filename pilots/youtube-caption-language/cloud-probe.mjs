const host="https://pamcp-caption-language-pilot.adamwarzecha.workers.dev/probe-dcad3483";
for(const id of ["qOUfdn-D-ig","EGaiXe_yITo","WKh5r_7cCz0","nhcAtFiN8ic","jNQXAC9IVRw"]){
 try{
 const response=await fetch(host+"?id="+id,{redirect:"error",signal:AbortSignal.timeout(30000)});
 const body=await response.json();
 console.log("CLOUD_PROBE "+JSON.stringify({http:response.status,...body}));
 if(body.stages?.some(s=>[401,403,429].includes(s.status)))break;
 }catch(e){console.log("CLOUD_PROBE "+JSON.stringify({id,error:e.name,cause:e.cause?.code??null}))}
}
