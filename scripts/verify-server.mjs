// Local verification origin. Serves ONLY public verification assets, never the
// application, backups, Git files, config, or user data. No third-party proxy.
import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {pathToFileURL} from 'node:url';
export function verificationServer(){
 return createServer(async(req,res)=>{
  const name=new URL(req.url,'http://127.0.0.1').pathname;
  const files={'/verify.html':['../verify.html','text/html; charset=utf-8'],'/verify.js':['../verify.js','text/javascript; charset=utf-8']};
  if(!files[name]){res.writeHead(404);res.end('Not found');return;}
  try{res.setHeader('Content-Type',files[name][1]);res.setHeader('Cache-Control','no-store');res.setHeader('Referrer-Policy','no-referrer');res.setHeader('X-Content-Type-Options','nosniff');res.end(await readFile(new URL(files[name][0],import.meta.url)));}
  catch{res.writeHead(500);res.end('Verification unavailable');}
 });
}
if(process.argv[1] && pathToFileURL(process.argv[1]).href===import.meta.url){
 const server=verificationServer();server.listen(4174,'127.0.0.1',()=>console.log('Verification origin: http://127.0.0.1:4174/verify.html'));
}
