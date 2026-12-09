import { inject, Injectable } from '@angular/core';
import { CompressedImageResult, MediaType } from '../models/calendar.models';
import { formatBytes } from '../utils/date-helpers';
import { SupabaseService } from './supabase.service';

export interface UploadedMediaResult {
  storage_path: string;
  public_url: string;
  compression_info: string;
  file_name: string;
}

export async function createLocalPreviewUrl(blob: Blob): Promise<string> {
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    return URL.createObjectURL(blob);
  }
  if (typeof FileReader !== 'undefined') {
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
      reader.onerror = () => reject(new Error('Failed to create local image preview.'));
      reader.readAsDataURL(blob);
    });
  }
  throw new Error('Local image preview URL APIs are unavailable in this environment.');
}

export function revokeLocalPreviewUrl(url: string | null | undefined): void {
  if (!url || !url.startsWith('blob:')) {
    return;
  }
  if (typeof URL !== 'undefined' && typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(url);
  }
}

const NON_IMAGE_ERROR =
  'Please upload an image cover (.jpg, .png, .webp) for the video thumbnail and place the video file in your Cloud Folder URL.';

@Injectable({ providedIn: 'root' })
export class ImageCompressionService {
  private readonly supabase = inject(SupabaseService);

  async compressToWebp(
    file: File,
    maxWidth = 1000,
    quality = 0.65,
  ): Promise<CompressedImageResult> {
    if (!file.type.startsWith('image/')) {
      throw new Error(NON_IMAGE_ERROR);
    }

    const decoded = await this.decodeImage(file);
    try {
      const naturalWidth = decoded.width;
      const naturalHeight = decoded.height;
      if (naturalWidth <= 0 || naturalHeight <= 0) {
        throw new Error('Could not read image dimensions.');
      }

      const targetWidth = naturalWidth > maxWidth ? maxWidth : naturalWidth;
      const targetHeight =
        naturalWidth > maxWidth
          ? Math.max(1, Math.round(naturalHeight * (maxWidth / naturalWidth)))
          : naturalHeight;

      const canvas = document.createElement('canvas');
      canvas.width = targetWidth;
      canvas.height = targetHeight;

      const ctx = canvas.getContext('2d');
      if (!ctx) {
        throw new Error('Could not initialize 2D canvas context for image compression.');
      }

      ctx.drawImage(decoded.source, 0, 0, targetWidth, targetHeight);

      const blob = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (result) => {
            if (!result) {
              reject(new Error('Failed to export compressed image as WebP.'));
              return;
            }
            resolve(result);
          },
          'image/webp',
          quality,
        );
      });

      const webpFileName = this.toWebpFileName(file.name);
      const webpFile = new File([blob], webpFileName, { type: 'image/webp' });
      const originalBytes = file.size;
      const compressedBytes = blob.size;
      const summaryText = `Compressed ${formatBytes(originalBytes)} → ${formatBytes(compressedBytes)} (.webp)`;

      return {
        blob,
        file: webpFile,
        originalBytes,
        compressedBytes,
        width: targetWidth,
        height: targetHeight,
        summaryText,
      };
    } finally {
      decoded.cleanup();
    }
  }

  async uploadCompressedFile(
    compressed: CompressedImageResult,
    dayDate: string,
    folder: 'meta' | 'ads' | 'newsletter',
  ): Promise<UploadedMediaResult> {
    const uniqueId =
      typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    const storagePath = `${dayDate}/${folder}/${uniqueId}.webp`;

    const { error } = await this.supabase.client.storage
      .from(this.supabase.bucket)
      .upload(storagePath, compressed.file, {
        contentType: 'image/webp',
        upsert: false,
      });

    if (error) {
      throw new Error(`Failed to upload image preview: ${error.message}`);
    }

    const { data } = this.supabase.client.storage
      .from(this.supabase.bucket)
      .getPublicUrl(storagePath);

    return {
      storage_path: storagePath,
      public_url: data.publicUrl,
      compression_info: compressed.summaryText,
      file_name: compressed.file.name,
    };
  }

  async uploadCompressedMedia(
    file: File,
    dayDate: string,
    folder: 'meta' | 'ads' | 'newsletter',
    mediaType: MediaType,
  ): Promise<UploadedMediaResult> {
    void mediaType;
    const compressed = await this.compressToWebp(file);
    return this.uploadCompressedFile(compressed, dayDate, folder);
  }

  async deleteMedia(storagePath: string): Promise<void> {
    const trimmed = storagePath.trim();
    if (!trimmed) {
      return;
    }

    const { error } = await this.supabase.client.storage
      .from(this.supabase.bucket)
      .remove([trimmed]);

    if (!error) {
      return;
    }

    const errorRecord = error as unknown as { statusCode?: string | number; status?: number; message?: string };
    const message = (errorRecord.message ?? '').toLowerCase();
    const isNotFound =
      errorRecord.statusCode === '404' ||
      errorRecord.statusCode === 404 ||
      errorRecord.status === 404 ||
      message.includes('not found') ||
      message.includes('object not found');

    if (isNotFound) {
      return;
    }

    console.error('Unexpected error deleting storage object:', error);
    throw new Error(`Failed to delete media: ${error.message}`);
  }

  private async decodeImage(file: File): Promise<{
    source: CanvasImageSource;
    width: number;
    height: number;
    cleanup: () => void;
  }> {
    if (typeof createImageBitmap === 'function') {
      try {
        const bitmap = await createImageBitmap(file);
        return {
          source: bitmap,
          width: bitmap.width,
          height: bitmap.height,
          cleanup: () => {
            if (typeof bitmap.close === 'function') {
              bitmap.close();
            }
          },
        };
      } catch {
        // Fall through to HTMLImageElement fallback.
      }
    }

    const objectUrl = URL.createObjectURL(file);
    try {
      const img = await new Promise<HTMLImageElement>((resolve, reject) => {
        const element = new Image();
        element.onload = () => resolve(element);
        element.onerror = () => reject(new Error('Unable to decode image file.'));
        element.src = objectUrl;
      });
      return {
        source: img,
        width: img.naturalWidth || img.width,
        height: img.naturalHeight || img.height,
        cleanup: () => {
          URL.revokeObjectURL(objectUrl);
        },
      };
    } catch (error) {
      URL.revokeObjectURL(objectUrl);
      throw error;
    }
  }

  private toWebpFileName(originalName: string): string {
    const trimmed = originalName.trim();
    if (!trimmed) {
      return 'preview.webp';
    }
    const dotIndex = trimmed.lastIndexOf('.');
    const base = dotIndex > 0 ? trimmed.slice(0, dotIndex) : trimmed;
    return `${base}.webp`;
  }
}
