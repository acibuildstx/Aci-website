import { HttpError } from './security.js';

// Keep pending review data away from older draft and published rows.
export const GALLERY_REVISION = 'owner-photos-v2';
export const GALLERY_DRAFT_ID = `${GALLERY_REVISION}:draft`;
export const GALLERY_PUBLISHED_ID = `${GALLERY_REVISION}:published`;

export function mediaPath(value) {
  if (typeof value !== 'string' || value.length > 300) return false;
  return /^\/?photos\/[a-z0-9-]+\/[a-zA-Z0-9._-]+\.webp$/.test(value) || /^\/api\/public-media\/portfolio\/[a-z0-9-]+\/[a-zA-Z0-9-]+\.webp$/.test(value);
}
const photoIdPattern = /^[a-zA-Z0-9_-]{1,100}$/;

export function galleryWithPhotoIds(data) {
  return { ...data, categories: data.categories.map(category => {
    const reserved = new Set(category.photos.map(photo => photo.id));
    const assigned = new Set();
    let nextId = 1;
    const photos = category.photos.map(photo => {
      let id = photo.id;
      if (typeof id !== 'string' || !photoIdPattern.test(id) || assigned.has(id)) {
        do { id = `legacy-${nextId++}`; } while (reserved.has(id) || assigned.has(id));
      }
      assigned.add(id);
      return { ...photo, id };
    });
    return { ...category, photos };
  }) };
}

export function validateGallery({ categories, heroImage }) {
  if (!Array.isArray(categories) || categories.length > 50 || (heroImage !== null && !mediaPath(heroImage))) throw new HttpError(400, 'Invalid gallery or hero image.');
  const slugs = new Set();
  let count = 0;
  for (const cat of categories) {
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(cat.slug) || cat.slug.length > 80 || slugs.has(cat.slug) || typeof cat.name !== 'string' || !cat.name.trim() || cat.name.length > 100 || typeof cat.visible !== 'boolean' || !Array.isArray(cat.photos)) throw new HttpError(400, 'Invalid or duplicate gallery category.');
    slugs.add(cat.slug);
    for (const photo of cat.photos) {
      if (++count > 1000 || !mediaPath(photo.url) || (photo.before_url && !mediaPath(photo.before_url)) || (photo.previous_url && !mediaPath(photo.previous_url)) || typeof photo.caption !== 'string' || photo.caption.length > 300) throw new HttpError(400, 'Invalid gallery photograph.');
    }
  }
  return { categories, heroImage };
}
export function parseGallery(payload) {
  const data = JSON.parse(payload);
  return Array.isArray(data) ? { categories: data, heroImage: null } : data;
}
export function publishedGallery(data) {
  return { categories: data.categories.filter(c => c.visible && c.slug !== "roofing" && c.name.trim().toLowerCase() !== "roofing"), heroImage: data.heroImage || null };
}
