export default {
 async fetch(req,env) {
  let p=new URL(req.url).pathname;
  if(p==='/reader' && req.method==='GET') {
   const article=await env.READER.fetch('https://reader.internal/article/'+env.SHARE);
   if(!article.ok) return new Response('reader unavailable',{status:article.status});
   return new Response((await article.json()).content,{headers:{'Cache-Control':'no-store'}});
  }
  if(env.PAGE && p==='/'+env.PAGE && req.method==='GET'){
   const state=await env.DB.prepare('select mode from control where id=1').first();
   if(state.mode==='wrong')return new Response('wrong page',{headers:{'Cache-Control':'no-store'}});
   return env.READER.fetch('https://reader.internal/article/'+env.SHARE)
  }
  if(env.HOOK && p==='/'+env.HOOK && req.method==='POST'){
   const body=(await req.text()).slice(0,1000);
   await env.DB.prepare('insert into receipts(at,title,body) values (?,?,?)').bind(Date.now(),req.headers.get('Title'),body).run();
   return new Response('OK')
  }
  return new Response(null,{status:404});
 }
}
