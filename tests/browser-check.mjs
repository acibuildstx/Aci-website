import { chromium } from '@playwright/test';
import assert from 'node:assert/strict';
import { readFileSync, mkdirSync } from 'node:fs';
const base=process.env.ACI_TEST_URL || 'http://127.0.0.1:8788';
const browser=await chromium.launch({headless:true, executablePath:process.env.ACI_CHROMIUM_PATH});
const results=[];
try {
 const page=await browser.newPage({reducedMotion:'reduce'}); const errors=[];page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base);
 const cards = page.locator('#tradeGrid button');
 await cards.first().waitFor();
 assert.deepEqual(await page.evaluate(async () => {
  await document.fonts.ready;
  return [...document.fonts].filter(font => font.status === 'loaded').map(font => font.family.replaceAll('"','')).sort();
 }), ['Cormorant Garamond','Plus Jakarta Sans']);
 assert.deepEqual(await cards.allTextContents(), [
  'Flooring','Tile','Photos coming soonPunch Lists / Make-Readies',
  'Outdoor Repairs & Improvements','Kitchen Renovations','Bathroom Renovations','Painting','Carpentry','Renovations',
  'Windows & Doors','Property Maintenance & Repairs'
 ]);
 assert.equal(await cards.nth(2).isDisabled(), true);
 assert.equal(await cards.locator('img').count(), 10);
 assert.equal(await page.getByRole('link', {name:'REQUEST AN ESTIMATE'}).getAttribute('href'), '#estimate-form');
 const missing = await page.request.get(base + '/missing-page-check');
 assert.equal(missing.status(), 404);
 assert.match(await missing.text(), /<h1[^>]*>Page not found<\/h1>/);
 for (const width of [320,375,767,768,960,1440]) {
  await page.setViewportSize({width,height:900});
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `Homepage overflow at ${width}px`);
  const share = page.locator('.reviews-referrals-home');
  assert.equal(await share.evaluate(el => getComputedStyle(el).textAlign), 'center');
  if ([375, 1440].includes(width)) {
   await share.getByRole('button', {name:'Send to a Friend'}).click();
   assert.equal(await share.locator('#shareOptions').isVisible(), true);
   assert.equal(await share.locator('#shareUrl').evaluate(el => getComputedStyle(el).textAlign), 'center');
   await share.getByRole('button', {name:'Send to a Friend'}).click();
  }
 }
 const starterCategories = await page.evaluate(() => window.ACI_CONFIG.starterCategories);
 const flooring = starterCategories.find(category => category.slug === 'flooring').photos;
 await cards.first().press('Enter');
 const photo = page.locator('#lightboxMedia img').last();
 assert.equal(await photo.getAttribute('src'), '/' + flooring[0].url);
 await page.keyboard.press('ArrowRight');
 assert.equal(await photo.getAttribute('src'), '/' + flooring[1].url);
 await page.locator('#photoNav button').first().click();
 assert.equal(await photo.getAttribute('src'), '/' + flooring[0].url);
 assert.equal(await page.locator('#lightbox').isVisible(), true);
 await page.keyboard.press('Escape');
 assert.equal(await page.locator('#lightbox').isVisible(), false);
 const weeklyPhotos = starterCategories[0].photos.slice(0, 3);
 const maintenance = starterCategories.find(category => category.slug === 'property-maintenance');
 await page.route('**/api/gallery', r => r.fulfill({json:{initialized:true,categories:[
  {slug:'painting', visible:true, photos:[{...weeklyPhotos[1], before_url:weeklyPhotos[2].url}, maintenance.photos[0]]},
  maintenance, {slug:'project-of-the-week', visible:true, photos:weeklyPhotos}
 ]}}));
 await page.reload();
 await page.locator('#weeklyPhoto').waitFor();
 assert.equal(await page.locator('#weekly-title').textContent(), "This Week's Project");
 assert.equal(await page.locator('#weeklyPhoto').getAttribute('alt'), "This Week's Project");
 assert.equal(await page.locator('#pairCarousel button.carousel-card').count(), 1);
 assert.ok(await cards.filter({hasText:'Painting'}).isDisabled());
 await page.locator('#pairCarousel button.carousel-card').click();
 assert.equal(await page.locator('#lightboxMedia img').count(), 2);
 await page.keyboard.press('Escape');
 assert.equal(await page.locator('#weeklyPhoto').getAttribute('src'), '/' + weeklyPhotos[0].url);
 assert.deepEqual(await page.locator('#previousCarousel img').evaluateAll(images => images.map(image => image.getAttribute('src'))),
  weeklyPhotos.slice(1).map(photo => '/' + photo.url));
 assert.deepEqual(await page.locator('#previousCarousel .carousel-card').allTextContents(), ['', '']);
 await page.goto(base + '/property-managers');
 await page.locator('#maintenanceCarousel').waitFor();
 assert.equal(await page.locator('.pm-cards li').filter({hasText:'Lockbox & Gate Access'}).locator('p').textContent(),
  'Direct keypad or lockbox entry for vacant units and vacation rentals.');
 assert.equal(await page.locator('#maintenanceCarousel .carousel-card').count(), maintenance.photos.length);
 assert.equal(await page.locator('main form button[type=submit]').count(), 1);
 await page.unroute('**/api/gallery');
 await page.goto(base);
 results.push('Trade covers, keyboard lightbox, weekly spotlight and photo-only archive, and maintenance carousel verified');
 await page.locator('#custName').fill('Test Customer');await page.locator('#custPhone').fill('4099190038');await page.locator('#custEmail').fill('test@example.com');await page.locator('#custLocation').fill('Galveston');await page.locator('#projectDesc').fill('Test only');
 await page.route('**/api/submit-inquiry',r=>r.fulfill({status:201,json:{saved:true,notification:'failed',inquiryId:'test-reference'}}));await page.locator('#submitBtn').click();await page.locator('#formFeedback').waitFor();assert.ok((await page.locator('#formFeedback').textContent()).includes('notification failed'));assert.ok(!(await page.locator('#formFeedback').textContent()).includes('securely sent'));results.push('Saved request with failed email shows accurate warning and reference');
 await page.locator('#serviceType').selectOption('Renovate');
 assert.equal(await page.locator('#serviceType').inputValue(), 'Renovate');
 await page.locator('#custName').fill('Test Customer');
 await page.locator('#custPhone').fill('4099190038');
 await page.locator('#custEmail').fill('test@example.com');
 await page.locator('#custLocation').fill('Galveston');
 await page.locator('#projectDesc').fill('Test only');
 await page.route('**/api/submit-inquiry', r => r.fulfill({status:201,json:{saved:true,notification:'accepted'}}));
 await page.locator('#submitBtn').click();
 await page.locator('#formFeedback').waitFor();
 assert.equal(await page.locator('#formFeedback').textContent(), 'Email sent.');
 results.push('Service request preset and accepted email copy verified with a mocked API');
 const response=await page.request.get(base+'/api/admin/state');assert.equal(response.status(),503);for(const path of ['/admin','/admin.html','/admin/'])assert.equal((await page.request.get(base+path)).status(),503);results.push('Real Pages local runtime blocks unconfigured admin aliases and API');
 // Owner UI tested with mocked auth-protected responses, not a real Cloudflare login.
 await page.route('**/admin.html',r=>r.fulfill({contentType:'text/html',body:readFileSync(new URL('../public/admin.html',import.meta.url),'utf8')}));
 const requestId = ' legacy +/% request ';
 await page.route('**/api/admin/inquiries', r => r.fulfill({json:{inquiries:[
  {ID:requestId,name:'Synthetic Customer',service:'Repair',location:'100 Example Street'},
  {name:'Missing request ID',service:'Repair',location:'Example Street'}
 ],next:null}}));
 const starter=[{slug:'kitchens',name:'Kitchen " <b>test</b>',visible:true,photos:[{id:'cover',url:'photos/kitchens/kitchen-cover.webp',caption:'" onfocus="bad()',is_cover:true, before_url:'photos/kitchens/kitchen-03.webp'},{id:'second',url:'photos/kitchens/kitchen-02.webp',caption:'Second'}]},{slug:'elsewhere',name:'Elsewhere',visible:true,photos:[]}];
 let saved, conflict = false, saveCount = 0;
 await page.route('**/api/admin/state',async r=>{
  if (r.request().method()==='POST') {
   saved=r.request().postDataJSON();
   if (conflict) return r.fulfill({status:409,json:{error:'The gallery changed in another session.'}});
   return r.fulfill({json:{ok:true,version:`version-${++saveCount}`}});
  }
  return r.fulfill({json:{initialized:true,version:'initial',categories:starter,heroImage:'photos/kitchens/kitchen-cover.webp'}});
 });
 await page.goto(base+'/admin.html');await page.locator('.photo-admin-card').first().waitFor();assert.equal(await page.locator('[data-cap-idx="0"]').getAttribute('onfocus'),null);
 const elsewhereCategory = page.getByRole('button', {name: /^Elsewhere/});
 await elsewhereCategory.press('Space');
 assert.equal(await elsewhereCategory.getAttribute('aria-pressed'), 'true');
 assert.equal(await elsewhereCategory.evaluate(el => document.activeElement === el), true);
 const kitchensCategory = page.getByRole('button', {name: /^Kitchen/});
 await kitchensCategory.press('Enter');
 assert.equal(await kitchensCategory.getAttribute('aria-pressed'), 'true');
 const missingId = page.locator('#inquiriesList li').filter({hasText:'Missing request ID'});
 await missingId.getByText('Request ID missing. Refresh to try again.').waitFor();
 assert.equal(await missingId.getByRole('button', {name:'Delete'}).count(), 0);
 assert.equal(await missingId.getByRole('link', {name:'Open in Estimator'}).count(), 0);
 const estimatorLink = page.getByRole('link', {name:'Open in Estimator'});
 assert.equal(await estimatorLink.getAttribute('href'), `https://aci-estimator.pages.dev/?${new URLSearchParams({inquiryId:requestId})}`);
 assert.equal(await estimatorLink.getAttribute('target'), '_blank');
 assert.equal(await estimatorLink.getAttribute('rel'), 'noopener');
 const remove = page.locator('#inquiriesList button');
 page.once('dialog', dialog => dialog.dismiss());
 await remove.click();
 assert.equal(await remove.count(), 1);
 const deleteUrl = url => url.pathname === '/api/admin/inquiries' && url.searchParams.has('id');
 const assertDeleteRequest = route => {
  assert.equal(route.request().method(), 'DELETE');
  assert.equal(new URL(route.request().url()).searchParams.get('id'), requestId);
 };
 await page.route(deleteUrl, route => {
  assertDeleteRequest(route);
  return route.fulfill({status:503, json:{error:'Attachment storage is unavailable.'}});
 }, {times:1});
 page.once('dialog', dialog => dialog.accept());
 await remove.click();
 await page.getByText('Unable to delete service request (HTTP 503). Refresh and try again.', {exact:true}).waitFor();
 assert.equal(await remove.isEnabled(), true);
 await page.route(deleteUrl, route => {
  assertDeleteRequest(route);
  return route.fulfill({json:{deleted:true}});
 });
 page.once('dialog', dialog => {
  assert.equal(dialog.message(), 'Delete this service request and any attached files?');
  return dialog.accept();
 });
 await remove.click();
 await remove.waitFor({state:'detached'});
 results.push('Owner deletion cancellation and confirmed removal verified with mocked API');
 results.push('Owner request link carries only the inquiry reference');
 for(const width of [320,390,768,1440]){await page.setViewportSize({width,height:900});assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),`Admin overflow ${width}`);}
 await page.locator('[data-move-p="1"]').first().click();await page.locator('#saveDraftBtn').click();await page.waitForFunction(()=>document.querySelector('#adminStatus').textContent.includes('Draft Saved'));assert.equal(saved.categories[0].photos[0].caption,'Second');
 await page.locator('[data-cover="1"]').click();await page.locator('[data-hero="0"]').click();await page.locator('#publishLiveBtn').click();await page.waitForFunction(()=>document.querySelector('#adminStatus').textContent.includes('Published Live'));assert.equal(saved.mode,'publish');assert.equal(saved.revision,'owner-photos-v2');assert.equal(saved.heroImage,'photos/kitchens/kitchen-cover.webp');assert.equal(saved.categories[0].photos[0].is_cover,true);
 results.push('Owner UI: 320–1440px, escaped captions, reordering, covers, hero and publishing payload verified with mocked API');
 await page.route('**/api/admin/upload',r=>r.fulfill({status:503,json:{error:'Upload failed for test'}}));await page.locator('#adminUploadInput').setInputFiles(new URL('../public/photos/kitchens/kitchen-cover.webp',import.meta.url).pathname);await page.waitForFunction(()=>document.querySelector('#adminStatus').textContent.includes('Upload failed'));assert.equal(await page.locator('.photo-admin-card').count(),2);results.push('Failed owner upload reports failure and adds no browser-only image');
 const photoFile = new URL('../public/photos/kitchens/kitchen-03.webp',import.meta.url).pathname;
 const status = page.locator('#adminStatus');
 const saveDraft = async () => {
  await page.locator('#saveDraftBtn').click();
  await page.waitForFunction(() => document.querySelector('#adminStatus').textContent.includes('Draft Saved'));
  return saved.categories[0].photos;
 };
 const openPhoto = async selector => {
  const chooser = page.waitForEvent('filechooser');
  await page.locator(selector).click();
  await (await chooser).setFiles(photoFile);
  await page.locator('#photoChangeDialog').waitFor();
 };
 const confirmPhoto = () => page.locator('#confirmPhotoChange').click();
 const pendingUpload = async () => {
  let complete;
  let started;
  const request = new Promise(resolve => { started = resolve; });
  await page.route('**/api/admin/upload', route => new Promise(resolve => {
   complete = async response => { await route.fulfill(response); resolve(); };
   started();
  }), { times: 1 });
  return { request, finish: response => complete(response) };
 };
 const mediaUrl = name => `/api/public-media/portfolio/kitchens/${name}.webp`;
 await openPhoto('[data-replace="second"]');
 assert.ok((await page.locator('#replacementPhotoPreview img').getAttribute('src')).startsWith('blob:'));
 assert.match(await page.locator('#currentPhotoPreview img').getAttribute('src'), /kitchen-02/);
 const replacement = await pendingUpload();
 await confirmPhoto();
 await replacement.request;
 assert.equal(await page.locator('#saveDraftBtn').isDisabled(),true);
 await page.locator('[data-move-p="-1"][data-pidx="1"]').click();
 await replacement.finish({json:{ok:true,publicUrl:mediaUrl('replacement')}});
 await page.waitForFunction(() => document.querySelector('#adminStatus').textContent.includes('Photo replaced'));
 assert.equal(await page.locator('#publishLiveBtn').isDisabled(),true);
 let photos = await saveDraft();
 assert.deepEqual(photos.map(photo=>photo.id), ['second','cover']);
 assert.deepEqual(photos[0], {...starter[0].photos[1],url:mediaUrl('replacement'),previous_url:starter[0].photos[1].url,is_cover:false});
 assert.deepEqual(photos[1],starter[0].photos[0]);

 await openPhoto('[data-replace="cover"]');
 const cover = await pendingUpload();
 await confirmPhoto();
 await cover.request;
 await cover.finish({json:{ok:true,publicUrl:mediaUrl('cover-replacement')}});
 await page.waitForFunction(() => document.querySelector('#adminStatus').textContent.includes('Photo replaced'));
 photos = await saveDraft();
 assert.deepEqual(photos[1],{...starter[0].photos[0],url:mediaUrl('cover-replacement'),previous_url:starter[0].photos[0].url});
 assert.equal(saved.heroImage,starter[0].photos[0].url);
 await page.locator('[data-restore-photo="cover"]').click();
 await confirmPhoto();
 photos = await saveDraft();
 assert.equal(photos[1].url,starter[0].photos[0].url);
 assert.equal(photos[1].previous_url,mediaUrl('cover-replacement'));

 await openPhoto('[data-ba="cover"]');
 const before = await pendingUpload();
 await confirmPhoto();
 await before.request;
 await page.locator('[data-move-p="-1"][data-pidx="1"]').click();
 await before.finish({json:{ok:true,publicUrl:mediaUrl('before')}});
 await page.waitForFunction(() => document.querySelector('#adminStatus').textContent.includes('Before photo linked'));
 photos = await saveDraft();
 assert.equal(photos[0].id,'cover');
 assert.equal(photos[0].before_url,mediaUrl('before'));
 assert.equal(photos[1].before_url,undefined);

 await openPhoto('[data-replace="second"]');
 await confirmPhoto();
 await page.waitForFunction(() => document.querySelector('#adminStatus').textContent.includes('Upload failed'));
 assert.equal(await page.locator('[data-replace="second"]').locator('xpath=ancestor::div[contains(@class,"photo-admin-card")]').locator('img').getAttribute('src'),mediaUrl('replacement'));

 await page.locator('[data-move-photo="second"]').click();
 await page.locator('#photoDestination').selectOption('elsewhere');
 await confirmPhoto();
 photos = await saveDraft();
 assert.deepEqual(photos.map(photo=>photo.id),['cover']);
 assert.equal(saved.categories[1].photos[0].id,'second');
 assert.equal(saved.categories[1].photos[0].url,mediaUrl('replacement'));

 await openPhoto('[data-ba="cover"]');
 const removed = await pendingUpload();
 await confirmPhoto();
 await removed.request;
 page.once('dialog',event=>event.accept());
 await page.locator('[data-del="0"]').click();
 await removed.finish({json:{ok:true,publicUrl:mediaUrl('unused')}});
 await page.waitForFunction(() => document.querySelector('#adminStatus').textContent.includes('No photo was updated'));
 assert.equal(await page.locator('.photo-admin-card').count(),0);
 for (const width of [375, 1440]) {
  await page.setViewportSize({width,height:800});
  await page.evaluate(() => window.scrollTo(0, 0));
  for (const selector of ['#weeklyUploadInput', '#saveDraftBtn', '#publishLiveBtn']) {
   const rect = await page.locator(selector).boundingBox();
   assert.ok(rect.y >= 0 && rect.y + rect.height <= 800, `${selector} visible without scrolling at ${width}px`);
  }
 }
 assert.equal(await page.locator('#weeklyUploadInput').getAttribute('multiple'), null);
 for (const name of ['first-week', 'second-week', 'third-week']) {
  await page.route('**/api/admin/upload', r => {
   assert.match(r.request().postDataBuffer().toString(), /project-of-the-week/);
   return r.fulfill({json:{ok:true,publicUrl:mediaUrl(name)}});
  }, {times:1});
  await page.locator('#weeklyUploadInput').setInputFiles(photoFile);
  await page.waitForFunction(() => document.querySelector('#adminStatus').textContent.includes('Project of the Week uploaded'));
 }
 await saveDraft();
 const weeklyOrder = () => saved.categories.find(c => c.slug === 'project-of-the-week').photos.map(photo => photo.url);
 assert.deepEqual(weeklyOrder(), ['third-week','second-week','first-week'].map(mediaUrl));
 await page.locator('#manageWeeklyBtn').click();
 await page.getByRole('button', {name:'Move photo later'}).nth(1).click();
 await saveDraft();
 assert.deepEqual(weeklyOrder(), ['third-week','first-week','second-week'].map(mediaUrl));
 await page.locator('[data-weekly="2"]').click();
 await saveDraft();
 assert.deepEqual(weeklyOrder(), ['second-week','third-week','first-week'].map(mediaUrl));
 page.once('dialog', event => event.accept());
 await page.locator('[data-del="2"]').click();
 await page.locator('[data-cap-idx="0"]').fill('Progress test');
 await saveDraft();
 await page.locator('#publishLiveBtn').click();
 await page.waitForFunction(() => document.querySelector('#adminStatus').textContent.includes('Published Live'));
 assert.deepEqual(weeklyOrder(), ['second-week','third-week'].map(mediaUrl));
 assert.equal(saved.mode, 'publish');
 const publishedPage = await browser.newPage();
 await publishedPage.route('**/api/public-media/**', route => route.fulfill({contentType:'image/webp',body:readFileSync(new URL('../public/photos/kitchens/kitchen-cover.webp',import.meta.url))}));
 await publishedPage.route('**/api/gallery', r => r.fulfill({json:{initialized:true,categories:saved.categories}}));
 await publishedPage.goto(base);
 await publishedPage.locator('#weekly-project').scrollIntoViewIfNeeded();
 await publishedPage.locator('#weeklyPhoto').waitFor();
 assert.equal(await publishedPage.locator('#weeklyPhoto').getAttribute('src'), mediaUrl('second-week'));
 assert.equal(await publishedPage.locator('#weeklyProgress').textContent(), 'Progress test');
 assert.equal(await publishedPage.locator('#previousCarousel img').getAttribute('src'), mediaUrl('third-week'));
 assert.equal(await publishedPage.locator('#weekly-project + #contact').count(), 1);
 await publishedPage.close();
 results.push('Owner Portal weekly uploads, automatic archive, reordering, promotion, removal and publishing verified with mocked API');
 conflict = true;
 await page.locator('#saveDraftBtn').click();
 await page.waitForFunction(() => document.querySelector('#adminStatus').textContent.includes('another session'));
 assert.ok((await status.textContent()).includes('changed'));
 results.push('Photo replacement, preview, draft gate, cover metadata, rollback, reorder, category move, removal, failed upload and save conflict verified');
 const mobile = await browser.newPage({reducedMotion:'reduce', isMobile:true, hasTouch:true});
 for (const width of [360, 375, 390, 412, 768, 1440]) {
  await mobile.setViewportSize({width,height:800});
  for (const path of ['/', '/reviews', '/property-managers', '/missing-page-check']) {
   await mobile.goto(base + path);
   assert.doesNotMatch(await mobile.locator('body').innerText(), /\bproof\b/i);
   if (path === '/') {
    const grid = mobile.locator('#tradeGrid');
    await grid.locator('img').first().waitFor();
    assert.equal(await grid.evaluate(el => getComputedStyle(el).gridTemplateColumns.split(' ').length), width <= 760 ? 2 : 3);
    await grid.locator('button').last().tap();
    await mobile.locator('#photoNav button').last().tap();
    assert.match(await mobile.locator('#lightboxCaption').textContent(), /Repairs · 2 \//);
    const controls = mobile.locator('#lightbox button');
    assert.ok(await controls.evaluateAll(buttons => {
      const boxes = buttons.map(b => b.getBoundingClientRect());
      return boxes.every((a,i) => boxes.slice(i+1).every(b =>
        a.right <= b.left || a.left >= b.right || a.top >= b.bottom || a.bottom <= b.top));
    }));
    await mobile.locator('#lightboxClose').tap();
    await mobile.evaluate(() => window.scrollTo({top:0,behavior:'instant'}));
    await mobile.waitForFunction(() => !document.querySelector('.mobile-actions').hasAttribute('data-overlap'));
   }
   const bar = mobile.getByRole('navigation', {name:'Quick contact'});
   assert.equal(await bar.isVisible(), true, `Quick contact at ${width} ${path}`);
   assert.deepEqual(await bar.getByRole('link').allTextContents(), ['Text Thomas']);
   assert.equal(await bar.getByRole('link').getAttribute('href'), 'sms:4099190038');
   assert.equal(await mobile.evaluate(() => document.documentElement.scrollWidth), width);
   assert.equal(await mobile.locator('.brand-phone').getAttribute('href'), 'tel:4099190038');
   assert.ok(await mobile.locator('.brand-phone').evaluate(phone => {
    const county = phone.previousElementSibling.getBoundingClientRect();
    const number = phone.getBoundingClientRect();
    return number.top >= county.bottom && Math.abs(number.left + number.width / 2 - county.left - county.width / 2) < 2;
   }));
   assert.equal(await mobile.locator('header nav a[href^="tel:"]').count(), 0);
   assert.equal(await mobile.locator('.footer-links').evaluate(el => getComputedStyle(el).display), 'flex');
   if (width === 1440) {
    assert.equal(await mobile.locator('.footer-links li').evaluateAll(links =>
     new Set(links.map(link => Math.round(link.getBoundingClientRect().top))).size), 1);
   }
   const submit = mobile.locator('#submitBtn');
   if (!await submit.count()) continue;
   await mobile.locator('#custName').focus();
   assert.equal(await bar.isVisible(), false);
   await mobile.locator('#custName').blur();
   await submit.evaluate(button => {
    const rect = button.getBoundingClientRect();
    window.scrollBy(0, rect.top + rect.height / 2 - (innerHeight - 36));
   });
   await mobile.waitForFunction(() => {
    const widget = document.querySelector('.mobile-actions');
    const submit = document.querySelector('#submitBtn');
    const a = widget.getBoundingClientRect(), b = submit.getBoundingClientRect();
    return a.left >= b.right || a.right <= b.left || a.top >= b.bottom || a.bottom <= b.top
      || getComputedStyle(widget).visibility === 'hidden';
   });
  }
 }
 await mobile.setViewportSize({width:375,height:800});
 await mobile.route('**/api/gallery', r => r.fulfill({json:{initialized:true,categories:[
  ...starterCategories,
  {slug:'project-of-the-week', visible:true, photos:weeklyPhotos}
 ]}}));
 for (const [path, id] of [['/', '#previousCarousel'], ['/property-managers', '#maintenanceCarousel']]) {
  await mobile.goto(base + path);
  const carousel = mobile.locator(id);
  const track = carousel.locator('.carousel-track');
  await track.scrollIntoViewIfNeeded();
  const dimensions = await track.evaluate(el => [el.clientWidth, el.firstElementChild.offsetWidth]);
  assert.ok(dimensions[1] < dimensions[0] && dimensions[1] > dimensions[0] / 2);
  const client = await mobile.context().newCDPSession(mobile);
  const rect = await track.boundingBox();
  const x = Math.round(rect.x + rect.width * .8), y = Math.round(rect.y + rect.height / 2);
  await client.send('Input.dispatchTouchEvent', {type:'touchStart', touchPoints:[{x,y}]});
  for (let distance = 20; distance <= 220; distance += 20) {
   await client.send('Input.dispatchTouchEvent', {type:'touchMove', touchPoints:[{x:x-distance,y}]});
  }
  await client.send('Input.dispatchTouchEvent', {type:'touchEnd', touchPoints:[]});
  await mobile.waitForFunction(selector => document.querySelector(selector + ' .carousel-track').scrollLeft > 20, id);
  const afterSwipe = await track.evaluate(el => new Promise(resolve => {
   let timer;
   const settle = () => {
    clearTimeout(timer);
    timer = setTimeout(() => {
     el.removeEventListener('scroll', settle);
     resolve(el.scrollLeft);
    }, 150);
   };
   el.addEventListener('scroll', settle);
   settle();
  }));
  await carousel.getByRole('button', {name:'Previous photo'}).click();
  await mobile.waitForFunction(({id, afterSwipe}) =>
   document.querySelector(id + ' .carousel-track').scrollLeft < afterSwipe - 2, {id, afterSwipe});
  const afterPrevious = await track.evaluate(el => el.scrollLeft);
  await carousel.getByRole('button', {name:'Next photo'}).click();
  await mobile.waitForFunction(({id, afterPrevious}) =>
   document.querySelector(id + ' .carousel-track').scrollLeft > afterPrevious + 2, {id, afterPrevious});
  await client.detach();
 }
 results.push('375px touch swipes and arrows on all carousels, zero page overflow, and no submit overlap');
 for (const javaScriptEnabled of [true, false]) {
  const formPage = await browser.newPage({ javaScriptEnabled });
  let payload;
  await formPage.route('**/api/submit-inquiry', route => {
   const request = route.request();
   const body = request.postDataBuffer();
   payload = new Response(body, { headers: { 'Content-Type': request.headers()['content-type'] } }).formData();
   assert.equal(new URL(request.url()).search, '');
   return javaScriptEnabled
    ? route.fulfill({status:201, json:{saved:true, notification:'accepted'}})
    : route.fulfill({status:201, contentType:'text/html', body:'<p>Request saved</p>'});
  });
  await formPage.goto(base + '/property-managers');
  for (const [id, value] of Object.entries({
   custName:'Example Customer', custPhone:'4095550100', custEmail:'customer@example.com',
   custLocation:'Example Street', projectDesc:'Repair the closet rod.', accessNotes:'Gate 1234',
  })) await formPage.locator('#' + id).fill(value);
  await formPage.locator('#submitBtn').press('Enter');
  if (javaScriptEnabled) {
   await formPage.locator('#formFeedback').waitFor();
   assert.equal(await formPage.locator('#formFeedback').textContent(), 'Email sent.');
  } else {
   await formPage.getByText('Request saved').waitFor({timeout: 8000});
  }
  assert.equal((await payload).get('accessNotes'), 'Gate 1234');
  await formPage.close();
 }
 await mobile.close();
 results.push('Access notes were sent in both JavaScript and native POST bodies');
 assert.deepEqual(errors,[]);results.push('No uncaught browser JavaScript errors');console.log(results.join('\n'));
} finally {await browser.close();}
