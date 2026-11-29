import { supabase } from '@/lib/supabaseClient';
import { isValidSocialMediaIdentifier, normalizeSocialMediaIdentifier } from '@/lib/socialMedia';
import { uploadFile, deleteFile } from '@/lib/storageClient';
import type {
  BusinessListing,
  BusinessListingCategory,
  BusinessListingMedia,
  BusinessListingStatus,
  DirectoryEngagementEventType,
  ServiceResponse,
} from '@/types';

const LISTING_IMAGE_FOLDER = 'business-listings';

export const BUSINESS_LISTING_CATEGORIES: BusinessListingCategory[] = [
  'gyms_academies',
  'recovery_wellness',
  'event_services',
  'gear_apparel',
  'nutrition_supplements',
  'local_business',
  'other',
];

export interface BusinessListingInput {
  owner_profile_id: string;
  title: string;
  category: BusinessListingCategory;
  description?: string | null;
  city?: string | null;
  state?: string | null;
  country_code?: string | null;
  address_line1?: string | null;
  postal_code?: string | null;
  latitude?: number | null;
  longitude?: number | null;
  google_place_id?: string | null;
  google_maps_url?: string | null;
  service_area?: string | null;
  timezone?: string | null;
  phone?: string | null;
  email?: string | null;
  website_url?: string | null;
  booking_url?: string | null;
  instagram?: string | null;
  services?: string[];
  opening_hours?: Record<string, string>;
  business_details?: Record<string, string | boolean | string[]>;
}

export interface BusinessListingUpdateOptions {
  newImageFiles?: File[];
  removedMediaIds?: string[];
  coverMediaId?: string | null;
  mediaOrderIds?: string[];
}

function cleanUrl(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('http://') || trimmed.startsWith('https://')) return trimmed;
  return `https://${trimmed}`;
}

function cleanInstagram(value: string | null | undefined): string | null {
  const trimmed = value?.trim();
  if (!trimmed) return null;
  return normalizeSocialMediaIdentifier(trimmed);
}

function cleanText(value: string | null | undefined): string | null {
  return value?.trim() || null;
}

function cleanCountryCode(value: string | null | undefined): string | null {
  const code = value?.trim().toUpperCase() ?? '';
  return /^[A-Z]{2}$/.test(code) ? code : null;
}

function cleanServices(values: string[] | null | undefined): string[] {
  return Array.from(new Set((values ?? [])
    .map((value) => value.trim())
    .filter(Boolean)
    .map((value) => value.slice(0, 120))))
    .slice(0, 12);
}

function cleanGoogleMapsUrl(value: string | null | undefined): string | null {
  const url = cleanUrl(value);
  if (!url) return null;
  try {
    const hostname = new URL(url).hostname.toLowerCase();
    const googleMapsHost = /^(?:www\.|maps\.)google\.[a-z.]+$/i.test(hostname);
    if (hostname === 'maps.app.goo.gl' || hostname === 'goo.gl' || googleMapsHost) return url;
  } catch {
    return null;
  }
  return null;
}

export const directoryService = {
  async getPublished(category?: BusinessListingCategory | 'all'): Promise<ServiceResponse<BusinessListing[]>> {
    try {
      let query = supabase
        .from('business_listings')
        .select('*')
        .eq('status', 'published')
        .order('is_featured', { ascending: false })
        .order('created_at', { ascending: false });

      if (category && category !== 'all') {
        query = query.eq('category', category);
      }

      const { data, error } = await query;
      if (error) return { data: null, error: error.message };
      return { data: (data ?? []) as BusinessListing[], error: null };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  async getAllForAdmin(): Promise<ServiceResponse<BusinessListing[]>> {
    try {
      const { data, error } = await supabase
        .from('business_listings')
        .select('*')
        .order('created_at', { ascending: false });

      if (error) return { data: null, error: error.message };
      return { data: (data ?? []) as BusinessListing[], error: null };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  async getMine(ownerProfileId: string): Promise<ServiceResponse<BusinessListing[]>> {
    try {
      const { data, error } = await supabase
        .from('business_listings')
        .select('*')
        .eq('owner_profile_id', ownerProfileId)
        .order('created_at', { ascending: false });

      if (error) return { data: null, error: error.message };
      return { data: (data ?? []) as BusinessListing[], error: null };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  async getPublishedBySlug(slug: string): Promise<ServiceResponse<BusinessListing>> {
    try {
      const { data, error } = await supabase
        .from('business_listings')
        .select('*')
        .eq('slug', slug)
        .eq('status', 'published')
        .maybeSingle();

      if (error) return { data: null, error: error.message };
      return { data: data as BusinessListing | null, error: null };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  async getMedia(listingId: string): Promise<ServiceResponse<BusinessListingMedia[]>> {
    try {
      const { data, error } = await supabase
        .from('business_listing_media')
        .select('*')
        .eq('listing_id', listingId)
        .order('sort_order')
        .order('created_at');

      if (error) return { data: null, error: error.message };
      return { data: (data ?? []) as BusinessListingMedia[], error: null };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  async submit(input: BusinessListingInput, imageFiles: File[] = []): Promise<ServiceResponse<BusinessListing>> {
    try {
      if (!input.title.trim()) return { data: null, error: 'The business or service name is required.' };
      if (imageFiles.length > 10) return { data: null, error: 'A maximum of 10 images is allowed.' };
      if (input.google_maps_url?.trim() && !cleanGoogleMapsUrl(input.google_maps_url)) {
        return { data: null, error: 'Enter a valid Google Maps URL.' };
      }
      if (input.instagram?.trim() && !isValidSocialMediaIdentifier('instagram', input.instagram)) {
        return { data: null, error: 'Enter a valid Instagram handle or profile URL.' };
      }

      let image_url: string | null = null;
      let image_storage_path: string | null = null;
      const uploadedImages: Array<{ url: string; key: string }> = [];

      for (const imageFile of imageFiles) {
        const { data: uploaded, error: uploadError } = await uploadFile(imageFile, LISTING_IMAGE_FOLDER);
        if (uploadError || !uploaded) {
          await Promise.all(uploadedImages.map((image) => deleteFile(image.key)));
          return { data: null, error: uploadError ?? 'Upload failed.' };
        }
        uploadedImages.push(uploaded);
      }
      image_url = uploadedImages[0]?.url ?? null;
      image_storage_path = uploadedImages[0]?.key ?? null;

      const { data, error } = await supabase
        .from('business_listings')
        .insert({
          owner_profile_id: input.owner_profile_id,
          title: input.title.trim(),
          category: input.category,
          description: input.description?.trim() || null,
          city: input.city?.trim() || null,
          state: input.state?.trim() || null,
          country_code: cleanCountryCode(input.country_code),
          address_line1: cleanText(input.address_line1),
          postal_code: cleanText(input.postal_code),
          latitude: input.latitude ?? null,
          longitude: input.longitude ?? null,
          google_place_id: cleanText(input.google_place_id),
          google_maps_url: cleanGoogleMapsUrl(input.google_maps_url),
          service_area: cleanText(input.service_area),
          timezone: cleanText(input.timezone),
          phone: input.phone?.trim() || null,
          email: input.email?.trim() || null,
          website_url: cleanUrl(input.website_url),
          booking_url: cleanUrl(input.booking_url),
          instagram: cleanInstagram(input.instagram),
          services: cleanServices(input.services),
          opening_hours: input.opening_hours ?? {},
          business_details: input.business_details ?? {},
          image_url,
          image_storage_path,
          status: 'pending_review',
        })
        .select()
        .single();

      if (error || !data) {
        await Promise.all(uploadedImages.map((image) => deleteFile(image.key)));
        return { data: null, error: error?.message ?? 'Unable to create business page.' };
      }

      if (uploadedImages.length > 0) {
        const { error: mediaError } = await supabase
          .from('business_listing_media')
          .insert(uploadedImages.map((image, index) => ({
            listing_id: data.id,
            image_url: image.url,
            storage_path: image.key,
            alt_text: `${input.title.trim()} — ${index + 1}`,
            is_cover: index === 0,
            sort_order: index,
          })));
        if (mediaError) {
          await supabase.from('business_listings').delete().eq('id', data.id);
          await Promise.all(uploadedImages.map((image) => deleteFile(image.key)));
          return { data: null, error: mediaError.message };
        }
      }

      return { data: data as BusinessListing, error: null };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  async update(
    id: string,
    input: BusinessListingInput,
    options: BusinessListingUpdateOptions = {},
  ): Promise<ServiceResponse<BusinessListing>> {
    const newImageFiles = options.newImageFiles ?? [];
    const removedMediaIds = new Set(options.removedMediaIds ?? []);
    const uploadedImages: Array<{ url: string; key: string }> = [];

    try {
      if (!input.title.trim()) return { data: null, error: 'The business or service name is required.' };
      if (newImageFiles.length > 10) return { data: null, error: 'A maximum of 10 new images is allowed.' };
      if (input.google_maps_url?.trim() && !cleanGoogleMapsUrl(input.google_maps_url)) {
        return { data: null, error: 'Enter a valid Google Maps URL.' };
      }
      if (input.instagram?.trim() && !isValidSocialMediaIdentifier('instagram', input.instagram)) {
        return { data: null, error: 'Enter a valid Instagram handle or profile URL.' };
      }

      const { data: currentMedia, error: mediaReadError } = await supabase
        .from('business_listing_media')
        .select('*')
        .eq('listing_id', id)
        .order('sort_order')
        .order('created_at');
      if (mediaReadError) return { data: null, error: mediaReadError.message };

      const retainedMedia = ((currentMedia ?? []) as BusinessListingMedia[])
        .filter((media) => !removedMediaIds.has(media.id));
      if (retainedMedia.length + newImageFiles.length > 10) {
        return { data: null, error: 'A maximum of 10 images is allowed.' };
      }

      const { error: updateError } = await supabase
        .from('business_listings')
        .update({
          title: input.title.trim(),
          category: input.category,
          description: cleanText(input.description),
          city: cleanText(input.city),
          state: cleanText(input.state),
          country_code: cleanCountryCode(input.country_code),
          address_line1: cleanText(input.address_line1),
          postal_code: cleanText(input.postal_code),
          latitude: input.latitude ?? null,
          longitude: input.longitude ?? null,
          google_place_id: cleanText(input.google_place_id),
          google_maps_url: cleanGoogleMapsUrl(input.google_maps_url),
          service_area: cleanText(input.service_area),
          timezone: cleanText(input.timezone),
          phone: cleanText(input.phone),
          email: cleanText(input.email),
          website_url: cleanUrl(input.website_url),
          booking_url: cleanUrl(input.booking_url),
          instagram: cleanInstagram(input.instagram),
          services: cleanServices(input.services),
          opening_hours: input.opening_hours ?? {},
          business_details: input.business_details ?? {},
          status: 'pending_review',
          rejection_reason: null,
        })
        .eq('id', id);
      if (updateError) return { data: null, error: updateError.message };

      const removedMedia = ((currentMedia ?? []) as BusinessListingMedia[])
        .filter((media) => removedMediaIds.has(media.id));
      if (removedMedia.length > 0) {
        const { error: deleteMediaError } = await supabase
          .from('business_listing_media')
          .delete()
          .eq('listing_id', id)
          .in('id', removedMedia.map((media) => media.id));
        if (deleteMediaError) return { data: null, error: deleteMediaError.message };
        await Promise.all(removedMedia.map((media) => deleteFile(media.storage_path)));
      }

      const retainedOrder = (options.mediaOrderIds ?? retainedMedia.map((media) => media.id))
        .filter((mediaId) => retainedMedia.some((media) => media.id === mediaId));
      for (const [sortOrder, mediaId] of retainedOrder.entries()) {
        const { error: sortError } = await supabase
          .from('business_listing_media')
          .update({ sort_order: sortOrder })
          .eq('id', mediaId)
          .eq('listing_id', id);
        if (sortError) return { data: null, error: sortError.message };
      }

      for (const imageFile of newImageFiles) {
        const { data: uploaded, error: uploadError } = await uploadFile(imageFile, LISTING_IMAGE_FOLDER);
        if (uploadError || !uploaded) {
          await Promise.all(uploadedImages.map((image) => deleteFile(image.key)));
          return { data: null, error: uploadError ?? 'Upload failed.' };
        }
        uploadedImages.push(uploaded);
      }

      if (uploadedImages.length > 0) {
        const nextSortOrder = retainedOrder.length;
        const { error: insertMediaError } = await supabase
          .from('business_listing_media')
          .insert(uploadedImages.map((image, index) => ({
            listing_id: id,
            image_url: image.url,
            storage_path: image.key,
            alt_text: `${input.title.trim()} — ${nextSortOrder + index + 1}`,
            is_cover: false,
            sort_order: nextSortOrder + index,
          })));
        if (insertMediaError) {
          await Promise.all(uploadedImages.map((image) => deleteFile(image.key)));
          return { data: null, error: insertMediaError.message };
        }
      }

      const { data: nextMedia, error: nextMediaError } = await supabase
        .from('business_listing_media')
        .select('*')
        .eq('listing_id', id)
        .order('sort_order')
        .order('created_at');
      if (nextMediaError) return { data: null, error: nextMediaError.message };

      const mediaRows = (nextMedia ?? []) as BusinessListingMedia[];
      const desiredCover = mediaRows.find((media) => media.id === options.coverMediaId)
        ?? mediaRows.find((media) => media.is_cover)
        ?? mediaRows[0]
        ?? null;

      if (mediaRows.length > 0) {
        const { error: clearCoverError } = await supabase
          .from('business_listing_media')
          .update({ is_cover: false })
          .eq('listing_id', id);
        if (clearCoverError) return { data: null, error: clearCoverError.message };
      }
      if (desiredCover) {
        const { error: coverError } = await supabase
          .from('business_listing_media')
          .update({ is_cover: true })
          .eq('id', desiredCover.id)
          .eq('listing_id', id);
        if (coverError) return { data: null, error: coverError.message };
      }

      const { data, error } = await supabase
        .from('business_listings')
        .update({
          image_url: desiredCover?.image_url ?? null,
          image_storage_path: desiredCover?.storage_path ?? null,
        })
        .eq('id', id)
        .select()
        .single();
      if (error || !data) return { data: null, error: error?.message ?? 'Unable to update business page.' };
      return { data: data as BusinessListing, error: null };
    } catch {
      await Promise.all(uploadedImages.map((image) => deleteFile(image.key)));
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  async updateStatus(
    id: string,
    status: BusinessListingStatus,
    rejectionReason?: string | null
  ): Promise<ServiceResponse<BusinessListing>> {
    try {
      const { data, error } = await supabase
        .from('business_listings')
        .update({
          status,
          rejection_reason: status === 'rejected' ? (rejectionReason?.trim() || null) : null,
        })
        .eq('id', id)
        .select()
        .single();

      if (error) return { data: null, error: error.message };
      return { data: data as BusinessListing, error: null };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  async setFeatured(id: string, isFeatured: boolean): Promise<ServiceResponse<BusinessListing>> {
    try {
      const { data, error } = await supabase
        .from('business_listings')
        .update({ is_featured: isFeatured })
        .eq('id', id)
        .select()
        .single();

      if (error) return { data: null, error: error.message };
      return { data: data as BusinessListing, error: null };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  async delete(id: string, imageStoragePath?: string | null): Promise<ServiceResponse<null>> {
    try {
      const { data: media } = await supabase
        .from('business_listing_media')
        .select('storage_path')
        .eq('listing_id', id);
      const storagePaths = Array.from(new Set([
        ...(media ?? []).map((item) => item.storage_path as string),
        ...(imageStoragePath ? [imageStoragePath] : []),
      ].filter(Boolean)));

      const { error } = await supabase
        .from('business_listings')
        .delete()
        .eq('id', id);

      if (error) return { data: null, error: error.message };
      await Promise.all(storagePaths.map((storagePath) => deleteFile(storagePath)));
      return { data: null, error: null };
    } catch {
      return { data: null, error: 'An unexpected error occurred.' };
    }
  },

  async trackEngagement(
    listingId: string,
    eventType: DirectoryEngagementEventType,
  ): Promise<void> {
    await supabase.rpc('track_directory_engagement', {
      target_listing_id: listingId,
      target_event_type: eventType,
    });
  },
};
