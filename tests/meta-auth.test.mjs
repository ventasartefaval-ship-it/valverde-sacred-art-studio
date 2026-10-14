import test from 'node:test';
import assert from 'node:assert/strict';
import {createMetaHandler} from '../src/lib/meta-ads/connection.server.ts';
const env={META_PUBLIC_ORIGIN:'https://valverde.example',META_APP_ID:'123',META_APP_SECRET:'test-only',META_OWNER_USER_ID:'11111111-1111-4111-8111-111111111111',META_TOKEN_ENCRYPTION_KEY:'ab'.repeat(32),SUPABASE_SERVICE_ROLE_KEY:'test-service',SUPABASE_URL:'https://db.example',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_test'};
const enc=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
async function fixture(){
 const keys=await crypto.subtle.generateKey({name:'ECDSA',namedCurve:'P-256'},true,['sign','verify']);
 const jwk={...await crypto.subtle.exportKey('jwk',keys.publicKey),kid:'test-key',alg:'ES256',use:'sig'};
 const payload=enc({alg:'ES256',typ:'JWT',kid:'test-key'})+'.'+enc({iss:env.SUPABASE_URL+'/auth/v1',sub:env.META_OWNER_USER_ID,aud:'authenticated',role:'authenticated',exp:Math.floor(Date.now()/1000)+3600,iat:Math.floor(Date.now()/1000)});
 const signed=await crypto.subtle.sign({name:'ECDSA',hash:'SHA-256'},keys.privateKey,new TextEncoder().encode(payload));
 return {jwk,token:payload+'.'+Buffer.from(signed).toString('base64url')};
}
test('production authentication verifies the signed JWT with project JWKS',async()=>{
 const {jwk,token}=await fixture();let privateReads=0;
 const h=createMetaHandler({env,fetcher:async(input,options={})=>{const url=String(input);if(url.includes('/.well-known/jwks.json'))return Response.json({keys:[jwk]});if(url.includes('/rest/v1/rpc/')){privateReads++;return Response.json(JSON.parse(options.body).p_operation==='health'?true:null)}throw Error('Unexpected authentication endpoint');}});
 const response=await h(new Request(env.META_PUBLIC_ORIGIN+'/api/meta-ads/status',{method:'POST',headers:{Origin:env.META_PUBLIC_ORIGIN,Authorization:'Bearer '+token}}));
 assert.equal(response.status,200);assert.equal((await response.json()).connected,false);assert.equal(privateReads,2);
});
test('a forged JWT cannot reach private storage',async()=>{
 const {jwk,token}=await fixture();const [header,payload]=token.split('.');let privateReads=0;
 const h=createMetaHandler({env,fetcher:async(input)=>{if(String(input).includes('/.well-known/jwks.json'))return Response.json({keys:[jwk]});privateReads++;throw Error('Unexpected private read');}});
 const response=await h(new Request(env.META_PUBLIC_ORIGIN+'/api/meta-ads/status',{method:'POST',headers:{Origin:env.META_PUBLIC_ORIGIN,Authorization:'Bearer '+header+'.'+payload+'.'+Buffer.alloc(64).toString('base64url')}}));
 assert.equal(response.status,403);assert.equal(privateReads,0);
});
