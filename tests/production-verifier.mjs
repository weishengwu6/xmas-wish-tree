import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {config} from '../config.js';

const verifier=new URL(config.verificationUrl);
const appOrigin=process.env.APP_ORIGIN||'https://weishengwu6.github.io';
assert.equal(verifier.protocol,'https:');
assert.notEqual(verifier.origin,appOrigin);

async function checkAsset(url, filename, contentType){
  const response=await fetch(url,{signal:AbortSignal.timeout(20000)});
  assert.equal(response.status,200,url.href);
  assert.equal(new URL(response.url).origin,verifier.origin,'Verifier redirects off its configured origin');
  assert.match(response.headers.get('content-type')||'',contentType);
  const expected=await readFile(new URL('../'+filename,import.meta.url),'utf8');
  const normalize=text=>text.replaceAll('\r\n','\n').trim();
  assert.equal(normalize(await response.text())===normalize(expected),true,`Published ${filename} differs from release source`);
  console.log(`Verified ${response.url}`);
}

await checkAsset(verifier,'verify.html',/^text\/html/i);
await checkAsset(new URL('./verify.js',verifier),'verify.js',/^(application|text)\/javascript/i);
