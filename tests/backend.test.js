import { onRequestDelete as deleteInquiry } from "../functions/api/inquiries/[id].js";
import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';
import { generateKeyPair, exportJWK, SignJWT } from 'jose';
import { onRequest as middleware } from '../functions/_middleware.js';
import { onRequestPost as submit } from '../functions/api/submit-inquiry.js';
import { onRequestPost as save, onRequestGet as state } from '../functions/api/admin/state.js';
import { onRequestDelete as deleteListedInquiry, onRequestGet as listInquiries } from '../functions/api/admin/inquiries.js';
import { onRequestGet as gallery } from '../functions/api/gallery.js';
import { onRequestPost as upload } from '../functions/api/admin/upload.js';
import { onRequestGet as privateMedia } from '../functions/api/media/[token].js';
import { onRequestGet as publicMedia } from '../functions/api/public-media/[[path]].js';
import { GALLERY_REVISION } from '../lib/gallery.js';
import { requireOwner, validateFile } from '../lib/security.js';
const schema = readFileSync(new URL('../schema.sql', import.meta.url), 'utf8');
function database() {
  const db = new DatabaseSync(':memory:'); db.exec(schema); db.exec(schema);
  function prepare(sql) { let values = []; return {
    bind(...v) { values = v; return this; },
    async all() { return { results: db.prepare(sql).all(...values) }; },
    async first() { return db.prepare(sql).get(...values) || null; },
    async run() { const { changes } = db.prepare(sql).run(...values); return { success: true, meta: { changes } }; }
  }; }
  return { prepare, async batch(statements) { db.exec('BEGIN'); try { const r=[]; for (const s of statements) r.push(await s.run()); db.exec('COMMIT'); return r; } catch (e) { db.exec('ROLLBACK'); throw e; } }, db };
}
function bucket() { const files = new Map(); return { files, async put(key, data) { files.set(key, await new Response(data).arrayBuffer()); }, async delete(key) { files.delete(key); }, async get(key) { return files.has(key) ? { body: files.get(key) } : null; } }; }
function env() { return { ACI_DB: database(), ACI_PRIVATE_BUCKET: bucket(), ACI_PUBLIC_BUCKET: bucket() }; }
function form(overrides = {}, files = []) { const f=new FormData(); for (const [k,v] of Object.entries({name:'Jane <b>Doe</b>',phone:'409-919-0038',email:'jane@example.com',location:'Galveston',service:'Repair',propertyType:'Residential',description:'Fix <script>bad()</script>',...overrides})) f.set(k,v); for (const file of files) f.append('files',file); return f; }
const request = (path, body, headers = {}) => new Request(`https://aci.test${path}`, { method: body ? 'POST' : 'GET', body, headers });
const run = (fn, request, env, params={}) => middleware({ request, env, next: () => fn({ request, env, params }) });
const image = () => new File([readFileSync(new URL('../public/photos/kitchens/kitchen-cover.webp', import.meta.url))], 'photo.webp', { type:'image/webp' });

test('owner routes fail closed with missing configuration or unsigned headers', async () => {
 for (const path of ['/admin','/admin/','/admin.html','/api/admin/state','/api/admin/upload','/api/media/'+'a'.repeat(32)]) {
  assert.equal((await run(() => new Response('secret'), request(path), {})).status,503);
  assert.equal((await run(() => new Response('secret'), request(path, null, {'Cf-Access-Authenticated-User-Email':'owner@example.com'}), {ACCESS_ISSUER:'https://test.cloudflareaccess.com',ACCESS_AUD:'app',OWNER_EMAILS:'owner@example.com'})).status,401);
 }
});
test('signed owner JWT: verifies signature, audience, expiry and owner allowlist; cookie works', async () => {
 const {publicKey,privateKey}=await generateKeyPair('RS256'); const jwk=await exportJWK(publicKey); jwk.kid='test-key'; jwk.alg='RS256';
 const original=globalThis.fetch; globalThis.fetch=async()=>Response.json({keys:[jwk]});
 const e={ACCESS_ISSUER:'https://jwt-test.cloudflareaccess.com',ACCESS_AUD:'app',OWNER_EMAILS:'owner@example.com'};
 async function token(email='owner@example.com',aud='app',expiry='2m') { return new SignJWT({email}).setProtectedHeader({alg:'RS256',kid:'test-key'}).setSubject('owner').setIssuedAt().setIssuer(e.ACCESS_ISSUER).setAudience(aud).setExpirationTime(expiry).sign(privateKey); }
 try {
  const good=await token(); assert.equal((await requireOwner(request('/admin',null,{'Cf-Access-Jwt-Assertion':good}),e)).email,'owner@example.com');
  assert.equal((await requireOwner(request('/api/public-media/draft',null,{Cookie:`CF_Authorization=${good}`}),e)).email,'owner@example.com');
  for (const bad of [await token('outsider@example.com'),await token('owner@example.com','wrong'),await token('owner@example.com','app','-1m'),good.slice(0,-5)+'AAAAA']) await assert.rejects(requireOwner(request('/admin',null,{'Cf-Access-Jwt-Assertion':bad}),e));
 } finally { globalThis.fetch=original; }
});
const ownerPassword = 'Local-test-only:16+characters';
const basic = (password = ownerPassword, username = 'owner', ip = '192.0.2.1') => ({
 Authorization: 'Basic ' + Buffer.from(`${username}:${password}`, 'utf8').toString('base64'),
 'CF-Connecting-IP': ip
});
test('password login challenges protected aliases and accepts only the owner credential', async () => {
 const e = { ...env(), OWNER_PASSWORD: ownerPassword };
 for (const path of ['/admin', '/admin/', '/admin.html', '/api/admin/state', '/api/admin/upload', '/api/media/' + 'a'.repeat(32)]) {
  const challenge = await run(() => new Response('owner'), request(path), e);
  assert.equal(challenge.status, 401);
  assert.equal(challenge.headers.get('WWW-Authenticate'), 'Basic realm="ACI Owner", charset="UTF-8"');
  assert.equal(challenge.headers.get('Cache-Control'), 'no-store');
  const allowed = await run(() => new Response('owner'), request(path, null, basic()), e);
  assert.equal(allowed.status, 200);
  assert.equal(allowed.headers.get('Cache-Control'), 'no-store');
 }
 for (const headers of [basic('wrong'), basic(ownerPassword, 'outsider'), { Authorization: 'Basic !!!' }, { 'Cf-Access-Authenticated-User-Email': 'owner@example.com' }]) {
  assert.equal((await run(() => new Response('secret'), request('/admin', null, headers), e)).status, 401);
 }
 // Passwords use UTF-8 and may contain colons; username is fixed.
 const unicode = { ...env(), OWNER_PASSWORD: 'A-long:pässword-for-owner' };
 assert.equal((await requireOwner(request('/admin', null, basic(unicode.OWNER_PASSWORD)), unicode)).authentication, 'password');
});
test('password login fails closed for weak secrets, missing D1, HTTP or existing Access configuration', async () => {
 for (const e of [{ ...env(), OWNER_PASSWORD: 'short' }, { OWNER_PASSWORD: ownerPassword }]) {
  assert.equal((await run(() => new Response('secret'), request('/admin', null, basic()), e)).status, 503);
 }
 const e = { ...env(), OWNER_PASSWORD: ownerPassword };
 const insecure = new Request('http://aci.test/admin', { headers: basic() });
 assert.equal((await run(() => new Response('secret'), insecure, e)).status, 403);
 const access = { ...e, ACCESS_ISSUER: 'https://test.cloudflareaccess.com', ACCESS_AUD: 'app', OWNER_EMAILS: 'owner@example.com' };
 assert.equal((await run(() => new Response('secret'), request('/admin', null, basic()), access)).status, 401);
 assert.equal((await run(() => new Response('secret'), request('/admin', null, basic()), { ...e, ACCESS_AUD: 'partial' })).status, 503);
});
test('owner sign-in throttle persists across requests without blocking customer submissions', async () => {
 const e = { ...env(), OWNER_PASSWORD: ownerPassword };
 for (let i = 0; i < 10; i++) assert.equal((await run(() => new Response('secret'), request('/admin', null, basic('wrong')), e)).status, 401);
 assert.equal((await run(() => new Response('secret'), request('/admin', null, basic()), e)).status, 429);
 assert.equal((await run(() => new Response('owner'), request('/admin', null, basic(ownerPassword, 'owner', '192.0.2.2')), e)).status, 200);
 assert.equal((await run(submit, request('/api/submit-inquiry', form()), e)).status, 201);
 e.ACI_DB.db.prepare("UPDATE inquiry_rate_limits SET bucket = 'owner-login:old-window:test' WHERE bucket LIKE 'owner-login:%'").run();
 assert.equal((await run(() => new Response('owner'), request('/admin', null, basic()), e)).status, 200);
});
test('public site and contact form do not depend on owner sign-in or its configuration', async () => {
 for (const e of [{}, { OWNER_PASSWORD: 'short' }, { OWNER_PASSWORD: ownerPassword, ACCESS_AUD: 'partial' }]) {
  for (const path of ['/', '/api/gallery', '/api/submit-inquiry']) {
   assert.equal((await run(() => new Response('public'), request(path), e)).status, 200);
  }
 }
 const e = { ...env(), OWNER_PASSWORD: ownerPassword };
 await run(submit, request('/api/submit-inquiry', form({}, [image()])), e);
 const row = e.ACI_DB.db.prepare('SELECT * FROM private_media_tokens').get();
 const path = '/api/media/' + row.token;
 assert.equal((await run(privateMedia, request(path), e, { token: row.token })).status, 401);
 assert.equal((await run(privateMedia, request(path, null, basic()), e, { token: row.token })).status, 200);
 // A storage failure in sign-in does not prevent the public homepage responding.
 e.ACI_DB.prepare = () => { throw new Error('private storage error'); };
 assert.equal((await run(() => new Response('secret'), request('/admin', null, basic()), e)).status, 500);
 assert.equal((await run(() => new Response('public'), request('/'), e)).status, 200);
});
test('cross-origin mutations rejected before storage', async () => {
 const e=env(); const response=await run(submit,request('/api/submit-inquiry',form(),{Origin:'https://evil.test'}),e); assert.equal(response.status,403); assert.equal(e.ACI_DB.db.prepare('SELECT COUNT(*) n FROM inquiries').get().n,0);
});
test('submission saved with attachment when email is unconfigured; never claims delivery', async () => {
 const e=env(); const r=await run(submit,request('/api/submit-inquiry',form({},[image()])),e); const data=await r.json(); assert.equal(r.status,201); assert.equal(data.saved,true); assert.equal(data.notification,'failed'); assert.equal(e.ACI_DB.db.prepare('SELECT COUNT(*) n FROM inquiries').get().n,1); assert.equal(e.ACI_DB.db.prepare('SELECT COUNT(*) n FROM private_media_tokens').get().n,1); assert.equal(e.ACI_PRIVATE_BUCKET.files.size,1);
});
test('Resend rejection, timeout, invalid JSON and accepted response remain truthful; HTML escaped', async () => {
 const original=globalThis.fetch;
 try {
  for (const outcome of ['rejected','timeout','invalid','accepted']) {
   const e={...env(),RESEND_API_KEY:'test-only',FROM_EMAIL:'website@example.com',ADMIN_NOTIFY_EMAIL:'owner@example.com'};
   globalThis.fetch=async(url,opts)=>{assert.equal(url,'https://api.resend.com/emails');const body=JSON.parse(opts.body);assert.ok(body.html.includes('&lt;script&gt;'));assert.ok(!body.html.includes('<script>'));assert.equal(opts.headers['Idempotency-Key'].startsWith('inq_'),true); if(outcome==='timeout')throw new Error('secret provider error');if(outcome==='invalid')return new Response('invalid');return outcome==='accepted'?Response.json({id:'email-123'}):Response.json({message:'private provider error'},{status:422});};
   const r=await run(submit,request('/api/submit-inquiry',form()),e);const data=await r.json();assert.equal(r.status,201);assert.equal(data.notification,outcome==='accepted'?'accepted':'failed');assert.equal(e.ACI_DB.db.prepare('SELECT status FROM email_notifications').get().status,data.notification);assert.equal(JSON.stringify(data).includes('private provider'),false);
  }
 } finally {globalThis.fetch=original;}
});
test('all files validated before any upload; invalid fields and signatures rejected', async () => {
 const e=env();const fake=new File(['<html>bad</html>'],'bad.webp',{type:'image/webp'});
 assert.equal((await run(submit,request('/api/submit-inquiry',form({},[image(),fake])),e)).status,400);assert.equal(e.ACI_PRIVATE_BUCKET.files.size,0);
 assert.equal((await run(submit,request('/api/submit-inquiry',form({email:'invalid'})),e)).status,400);
 await assert.rejects(validateFile(new File(['<svg/>'],'bad.svg',{type:'image/svg+xml'})));
 assert.equal((await run(submit,request('/api/submit-inquiry',form({},Array.from({length:6},image))),e)).status,400);
});
test('D1 failure cleans uploaded files; generic error hides internals', async () => {
 const e=env();e.ACI_DB.batch=async()=>{throw new Error('secret database credential');};
 const r=await run(submit,request('/api/submit-inquiry',form({},[image()])),e);assert.equal(r.status,500);assert.equal(e.ACI_PRIVATE_BUCKET.files.size,0);assert.equal((await r.text()).includes('secret'),false);
});
test('shared rate counter rejects attempt six', async () => {
 const e=env();for(let i=0;i<5;i++)assert.equal((await run(submit,request('/api/submit-inquiry',form()),e)).status,201);
 assert.equal((await run(submit,request('/api/submit-inquiry',form()),e)).status,429);
});
test('oversized body rejected before parsing', async () => {
 const r=await run(submit,request('/api/submit-inquiry','x',{'Content-Length':String(100*1024*1024)}),env());assert.equal(r.status,413);
});
const categories=[{slug:'kitchens',name:'Kitchen <img src=x onerror=bad()>',visible:true,photos:[{url:'photos/kitchens/kitchen-cover.webp',caption:'Quote " & <script>',is_cover:true}]},{slug:'hidden',name:'Hidden',visible:false,photos:[]}];
const ownerState = async e => (await state({env:e})).json();
const ownerSave = async (env, data) => (await save({
 env, request:request('/api/admin/state',JSON.stringify({revision:GALLERY_REVISION,heroImage:null,...data}))
})).json();

test('gallery draft isolated, publish atomic, hidden categories filtered, empty publication retained', async () => {
 const e=env();
 const draft=await ownerSave(e,{mode:'draft',categories,version:null});
 assert.equal((await (await gallery({env:e})).json()).initialized,false);
 assert.equal((await ownerState(e)).categories.length,2);
 const published=await ownerSave(e,{mode:'publish',categories,version:draft.version});
 assert.equal((await (await gallery({env:e})).json()).categories.length,1);
 const empty=await ownerSave(e,{mode:'publish',categories:[],version:published.version});
 assert.deepEqual((await (await gallery({env:e})).json()).categories,[]);
 const bad=structuredClone(categories);bad[0].photos[0].url='javascript:alert(1)';
 await assert.rejects(ownerSave(e,{mode:'publish',categories:bad,version:empty.version}), error => error.status === 400);
});

test('legacy IDs are stable and concurrent gallery saves cannot overwrite the winning draft', async () => {
 const e=env();
 const legacy=structuredClone(categories);
 legacy[0].photos.push({id:'legacy-1',url:'photos/kitchens/kitchen-02.webp',caption:''});
 legacy[0].photos.push({...legacy[0].photos[1]});
 e.ACI_DB.db.prepare('INSERT INTO gallery_state (id, payload, updated_at) VALUES (?, ?, ?)')
  .run(`${GALLERY_REVISION}:published`,JSON.stringify(legacy),'2026-01-01');
 const initial=await ownerState(e);
 assert.deepEqual(initial.categories[0].photos.map(p=>p.id),['legacy-2','legacy-1','legacy-3']);
 assert.deepEqual(await ownerState(e),initial);
 const updated=structuredClone(initial.categories);
 const target=updated[0].photos[0];
 target.previous_url=target.url;
 target.url='/api/public-media/portfolio/kitchens/fresh.webp';
 const races=await Promise.allSettled([
  ownerSave(e,{mode:'draft',categories:updated,version:initial.version}),
  ownerSave(e,{mode:'draft',categories:initial.categories,version:initial.version})
 ]);
 assert.equal(races[0].status,'fulfilled');
 assert.equal(races[1].reason.status,409);
 assert.deepEqual((await ownerState(e)).categories,updated);
 assert.equal((await (await gallery({env:e})).json()).categories[0].photos[0].url,target.previous_url);
 await assert.rejects(ownerSave(e,{mode:'publish',categories:initial.categories,version:initial.version}), error=>error.status===409);
 await ownerSave(e,{mode:'publish',categories:updated,version:races[0].value.version});
 const live=(await (await gallery({env:e})).json()).categories[0].photos[0];
 assert.equal(live.url,target.url);
 assert.equal(live.previous_url,undefined);
});

test('legacy gallery rows and stale portal saves cannot override the reviewed gallery', async () => {
 const e = env();
 const insert = e.ACI_DB.db.prepare('INSERT INTO gallery_state (id, payload, updated_at) VALUES (?, ?, ?)');
 const legacy = JSON.stringify({ categories, heroImage: 'photos/kitchens/cover.webp' });
 insert.run('draft', legacy, '2026-01-01');
 insert.run('published', legacy, '2026-01-01');
 assert.equal((await (await gallery({ env: e })).json()).initialized, false);
 assert.equal((await (await state({ env: e })).json()).initialized, false);
 await assert.rejects(
  save({ env: e, request: request('/api/admin/state', JSON.stringify({ mode: 'publish', categories, heroImage: null })) }),
  error => error.status === 409
 );
 assert.equal(e.ACI_DB.db.prepare('SELECT COUNT(*) AS count FROM gallery_state').get().count, 2);
});
test('private attachment requires auth at middleware; expiry and unsafe names handled safely',async()=>{
 const e=env();await run(submit,request('/api/submit-inquiry',form({},[image()])),e);const row=e.ACI_DB.db.prepare('SELECT * FROM private_media_tokens').get();
 assert.equal((await run(privateMedia,request('/api/media/'+row.token),e,{token:row.token})).status,503);
 e.ACI_DB.db.prepare('UPDATE private_media_tokens SET original_name=?').run('bad"\r\nX-Evil:yes.webp');
 const response=await privateMedia({env:e,params:{token:row.token}});assert.equal(response.headers.get('Content-Type'),'application/octet-stream');assert.ok(response.headers.get('Content-Disposition').includes('%0D%0A'));assert.equal(response.headers.get('X-Evil'),null);
 e.ACI_DB.db.prepare('UPDATE private_media_tokens SET expires_at=0').run();await assert.rejects(privateMedia({env:e,params:{token:row.token}}),err=>err.status===410);
});
test('unpublished R2 photo denied; only published photo becomes public, originals never exposed',async()=>{
 const e=env();const key='portfolio/kitchens/abc.webp',url='/api/public-media/'+key;await e.ACI_PUBLIC_BUCKET.put(key,new Uint8Array([1,2]));
 await assert.rejects(publicMedia({env:e,request:request(url),params:{path:key}}),err=>err.status===503);
 const c=structuredClone(categories);c[0].photos[0].url=url;
 await ownerSave(e,{mode:'publish',categories:c,version:null});assert.equal((await publicMedia({env:e,request:request(url),params:{path:key}})).status,200);
 await assert.rejects(publicMedia({env:e,request:request(url),params:{path:'originals/private.jpg'}}),err=>err.status===404);
});
test('admin upload validates bytes and rolls back failed R2 write',async()=>{
 const e=env();const f=new FormData();f.set('webp',image());f.set('original',image());f.set('category','kitchens');e.ACI_PUBLIC_BUCKET.put=async()=>{throw new Error('R2 failed');};await assert.rejects(upload({env:e,request:request('/api/admin/upload',f)}));assert.equal(e.ACI_PRIVATE_BUCKET.files.size,0);
});

test('replacement uploads with the same source filename get fresh keys and preserve both assets', async () => {
 const e=env();
 const add=async () => {
  const body=new FormData();
  body.set('webp',image());
  body.set('original',image());
  body.set('category','kitchens');
  return (await (await upload({env:e,request:request('/api/admin/upload',body)})).json()).publicUrl;
 };
 const oldUrl=await add();
 const oldKey=oldUrl.replace('/api/public-media/','');
 const oldBytes=Buffer.from(e.ACI_PUBLIC_BUCKET.files.get(oldKey));
 const replacementUrl=await add();
 assert.notEqual(replacementUrl,oldUrl);
 assert.match(replacementUrl,/^\/api\/public-media\/portfolio\/kitchens\/[0-9a-f-]{36}\.webp$/);
 assert.equal(e.ACI_PUBLIC_BUCKET.files.size,2);
 assert.equal(e.ACI_PRIVATE_BUCKET.files.size,2);
 assert.deepEqual(Buffer.from(e.ACI_PUBLIC_BUCKET.files.get(oldKey)),oldBytes);
});

test('native property manager submission keeps optional details in the saved request', async () => {
 const e = env();
 const response = await run(submit, request('/api/submit-inquiry', form({
  service: 'Property Management',
  propertyType: 'Rental / Managed Property',
  role: 'Property Manager',
  company: 'Example Management',
  priority: '2026-12-15',
  description: 'Repair the closet rod.'
 })), e);
 assert.equal(response.status, 201);
 const { inquiryId } = await response.json();
 assert.equal(
  e.ACI_DB.db.prepare('SELECT description FROM inquiries WHERE id = ?').get(inquiryId).description,
  'Role: Property Manager\nCompany: Example Management\nTarget completion date: 2026-12-15\nRepair the closet rod.'
 );
});

test('property manager access notes are optional, bounded, and included once in storage and email', async () => {
 const e = { ...env(), RESEND_API_KEY: 'test-only', FROM_EMAIL: 'website@example.com', ADMIN_NOTIFY_EMAIL: 'owner@example.com' };
 const original = globalThis.fetch;
 let email;
 globalThis.fetch = async (_url, options) => {
  email = JSON.parse(options.body);
  return Response.json({ id: 'email-test' });
 };
 try {
  const propertyRequest = { service: 'Property Management', description: 'Repair the closet rod.' };
  const response = await run(submit, request('/api/submit-inquiry', form({
   ...propertyRequest, accessNotes: '  Gate <1234>  ',
  })), e);
  assert.equal(response.status, 201);
  const { inquiryId, notification } = await response.json();
  assert.equal(notification, 'accepted');
  const description = id => e.ACI_DB.db.prepare('SELECT description FROM inquiries WHERE id = ?').get(id).description;
  assert.equal(description(inquiryId), 'Lockbox / Gate Access: Gate <1234>\nRepair the closet rod.');
  assert.match(email.html, /Lockbox \/ Gate Access: Gate &lt;1234&gt;/);
  assert.equal(email.html.match(/Lockbox \/ Gate Access:/g).length, 1);
  const withoutNotes = await run(submit, request('/api/submit-inquiry', form(propertyRequest)), e);
  assert.equal(description((await withoutNotes.json()).inquiryId), propertyRequest.description);
  const tooLong = await run(submit, request('/api/submit-inquiry', form({
   ...propertyRequest, accessNotes: 'x'.repeat(201),
  })), e);
  assert.equal(tooLong.status, 400);
 } finally {
  globalThis.fetch = original;
 }
});

test('owner inquiry list paginates by stable request order and omits extra customer data', async () => {
  const e = env();
  e.OWNER_PASSWORD = 'synthetic-owner-password';
  const path = '/api/admin/inquiries';
  assert.equal((await run(listInquiries, request(path), e)).status, 401);
  const headers = { Authorization: 'Basic ' + Buffer.from('owner:' + e.OWNER_PASSWORD).toString('base64') };
  const insert = e.ACI_DB.db.prepare('INSERT INTO inquiries VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  const ids = Array.from({ length: 26 }, (_, index) =>
    `inq_00000000-0000-4000-8000-${String(index).padStart(12, '0')}`);
  for (const id of ids) {
    insert.run(id, 'Test customer', '4095550100', 'customer@example.com', 'Example Street',
      'Repair', 'Residential', 'Example work', '2026-12-05T12:00:00Z');
  }
  const first = await run(listInquiries, request(path, null, headers), e);
  assert.equal(first.headers.get('Cache-Control'), 'no-store');
  const page = await first.json();
  assert.deepEqual(page.inquiries.map(row => row.id), ids.slice(1).reverse());
  assert.deepEqual(Object.keys(page.inquiries[0]).sort(), ['created_at', 'id', 'location', 'name', 'service']);
  e.ACI_DB.db.prepare("DELETE FROM inquiries WHERE id = ?").run(page.inquiries.at(-1).id);
  const second = await run(listInquiries, request(`${path}?after=${page.next}`, null, headers), e);
  const rest = await second.json();
  assert.deepEqual(rest.inquiries.map(row => row.id), [ids[0]]);
  assert.equal(rest.next, null);
});

test('only the owner can delete a request and its private files, with retry after R2 failure', async () => {
  const e = { ...env(), OWNER_PASSWORD: ownerPassword };
  const create = async files => (await (await run(submit, request('/api/submit-inquiry', form({}, files)), e)).json()).inquiryId;
  const id = await create([image(), image()]);
  const other = await create([image()]);
  const remove = (headers, target = id) => run(deleteInquiry, new Request('https://aci.test/api/inquiries/' + target,
    { method: 'DELETE', headers }), e, { id: target });
  assert.equal((await remove({})).status, 401);
  assert.equal((await remove({...basic(), Origin:'https://outside.test'})).status, 403);
  assert.equal((await remove(basic(), 'bad%2Fid')).status, 400);
  const storage = e.ACI_PRIVATE_BUCKET;
  assert.equal(storage.files.size, 3);
  const original = storage.delete;
  storage.delete = async () => { throw new Error('R2 unavailable'); };
  assert.equal((await remove(basic())).status, 500);
  assert.equal(storage.files.size, 3);
  storage.delete = original;
  assert.equal((await remove(basic())).status, 200);
  assert.equal((await remove(basic())).status, 404);
  assert.equal(storage.files.size, 1);
  assert.ok([...storage.files.keys()][0].startsWith('customer-submissions/' + other + '/'));
  for (const table of ['inquiries','private_media_tokens','email_notifications']) {
    const column = table === 'inquiries' ? 'id' : 'inquiry_id';
    assert.deepEqual(e.ACI_DB.db.prepare(`SELECT ${column} AS id FROM ${table}`).all().map(row => row.id), [other]);
  }
});

test('owner can delete an inquiry without attachments when private storage is unavailable', async () => {
  const e = { ...env(), OWNER_PASSWORD: ownerPassword };
  const submission = await run(submit, request('/api/submit-inquiry', form()), e);
  assert.equal(submission.status, 201);
  const { inquiryId: id } = await submission.json();
  assert.equal(e.ACI_DB.db.prepare('SELECT COUNT(*) AS count FROM private_media_tokens').get().count, 0);
  delete e.ACI_PRIVATE_BUCKET;

  const response = await run(deleteInquiry, new Request(`https://aci.test/api/inquiries/${id}`, {
    method: 'DELETE',
    headers: { ...basic(), Origin: 'https://aci.test', 'Sec-Fetch-Site': 'same-origin' }
  }), e, { id });

  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { deleted: true });
  assert.equal(e.ACI_DB.db.prepare('SELECT id FROM inquiries WHERE id = ?').get(id), undefined);
  assert.equal(e.ACI_DB.db.prepare('SELECT inquiry_id FROM email_notifications WHERE inquiry_id = ?').get(id), undefined);
});

test('owner can delete an older inquiry ID returned by the portal', async () => {
  const e = { ...env(), OWNER_PASSWORD: ownerPassword };
  const id = 'inq_handoff_test_20261205';
  const other = 'inq_preview_test_20261205';
  const insert = e.ACI_DB.db.prepare('INSERT INTO inquiries VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  for (const inquiryId of [id, other]) {
    insert.run(inquiryId, 'Test request', '4095550100', 'test@example.com', 'Example Street',
      'Repair', 'Residential', 'Example work', '2026-12-05T12:00:00Z');
  }
  const response = await run(deleteInquiry, new Request('https://aci.test/api/inquiries/' + id, {
    method: 'DELETE', headers: basic()
  }), e, { id });
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { deleted: true });
  assert.deepEqual(e.ACI_DB.db.prepare('SELECT id FROM inquiries').all().map(row => row.id), [other]);
  const list = await run(listInquiries, request('/api/admin/inquiries?after=' + other, null, basic()), e);
  assert.equal(list.status, 200);
  assert.deepEqual((await list.json()).inquiries.map(row => row.id), [other]);
});


test('portal deletion preserves IDs from a legacy uppercase column and cleans up attachments', async () => {
  const e = { ...env(), OWNER_PASSWORD: ownerPassword };
  e.ACI_DB.db.exec('ALTER TABLE inquiries RENAME COLUMN id TO ID');
  const id = ' legacy +/% request ';
  const other = id.trim();
  const insert = e.ACI_DB.db.prepare('INSERT INTO inquiries VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)');
  for (const key of [id, other, '..']) {
    insert.run(key, 'Test request', '4095550100', 'test@example.com', 'Example Street',
      'Repair', 'Residential', 'Example work', '2026-12-05T12:00:00Z');
  }
  const objectKey = `customer-submissions/${id}/attachment`;
  await e.ACI_PRIVATE_BUCKET.put(objectKey, 'photo');
  const otherObjectKey = `customer-submissions/${other}/attachment`;
  await e.ACI_PRIVATE_BUCKET.put(otherObjectKey, 'keep this photo');
  e.ACI_DB.db.prepare('INSERT INTO private_media_tokens VALUES (?, ?, ?, ?, ?, ?)')
    .run('test-token', id, objectKey, 'test.webp', 'image/webp', 2000000000);

  const list = await run(listInquiries, request('/api/admin/inquiries', null, basic()), e);
  const { inquiries } = await list.json();
  assert.ok(inquiries.every(row => typeof row.id === 'string' && !Object.hasOwn(row, 'ID')));
  assert.equal(new URL('/api/inquiries/' + encodeURIComponent('..'), 'https://aci.test').pathname, '/api/');
  const remove = (query, headers) => run(deleteListedInquiry, new Request(
    'https://aci.test/api/admin/inquiries?' + query, { method: 'DELETE', headers }
  ), e);
  const query = new URLSearchParams({ id: inquiries.find(row => row.id === id).id });
  assert.equal((await remove(query, {})).status, 401);
  assert.equal((await remove(query, { ...basic(), Origin: 'https://outside.test' })).status, 403);
  assert.equal((await remove(new URLSearchParams([['id', id], ['id', other]]), basic())).status, 400);
  const response = await remove(query, basic());
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { deleted: true });
  assert.equal((await remove(new URLSearchParams({ id: inquiries.find(row => row.id === '..').id }), basic())).status, 200);
  assert.equal((await remove(query, basic())).status, 404);
  assert.deepEqual(e.ACI_DB.db.prepare('SELECT id AS id FROM inquiries').all().map(row => row.id), [other]);
  assert.deepEqual([...e.ACI_PRIVATE_BUCKET.files.keys()], [otherObjectKey]);
  assert.equal(e.ACI_DB.db.prepare('SELECT COUNT(*) AS count FROM private_media_tokens').get().count, 0);
});
