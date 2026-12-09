import { TestBed } from '@angular/core/testing';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CompressedImageResult } from '../models/calendar.models';
import {
  createLocalPreviewUrl,
  ImageCompressionService,
  revokeLocalPreviewUrl,
} from './image-compression.service';
import { SupabaseService } from './supabase.service';

describe('ImageCompressionService', () => {
  let service: ImageCompressionService;
  let storageFromMock: ReturnType<typeof vi.fn>;
  let uploadMock: ReturnType<typeof vi.fn>;
  let getPublicUrlMock: ReturnType<typeof vi.fn>;
  let removeMock: ReturnType<typeof vi.fn>;
  let drawImageMock: ReturnType<typeof vi.fn>;
  let toBlobMock: ReturnType<typeof vi.fn>;
  let originalCreateImageBitmap: typeof globalThis.createImageBitmap | undefined;

  beforeEach(() => {
    uploadMock = vi.fn().mockResolvedValue({ data: { path: 'mock' }, error: null });
    getPublicUrlMock = vi.fn().mockImplementation((path: string) => ({
      data: { publicUrl: `https://cdn.palomo.test/storage/v1/object/public/marketing-previews/${path}` },
    }));
    removeMock = vi.fn().mockResolvedValue({ data: [], error: null });

    storageFromMock = vi.fn(() => ({
      upload: uploadMock,
      getPublicUrl: getPublicUrlMock,
      remove: removeMock,
    }));

    const mockSupabase = {
      bucket: 'marketing-previews',
      client: {
        storage: {
          from: storageFromMock,
        },
      },
    };

    drawImageMock = vi.fn();
    toBlobMock = vi.fn((cb: BlobCallback, type?: string, quality?: number) => {
      void type;
      void quality;
      cb(new Blob([new Uint8Array(1024 * 120)], { type: 'image/webp' }));
    });

    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: drawImageMock,
    } as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLCanvasElement.prototype, 'toBlob').mockImplementation(
      toBlobMock as unknown as HTMLCanvasElement['toBlob'],
    );

    originalCreateImageBitmap = globalThis.createImageBitmap;

    TestBed.configureTestingModule({
      providers: [{ provide: SupabaseService, useValue: mockSupabase }],
    });
    service = TestBed.inject(ImageCompressionService);
  });

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalCreateImageBitmap) {
      globalThis.createImageBitmap = originalCreateImageBitmap;
    } else {
      delete (globalThis as { createImageBitmap?: unknown }).createImageBitmap;
    }
  });

  it('rejects non-image files with clear video-cover guidance', async () => {
    const videoFile = new File([new Uint8Array(1024)], 'campaign.mp4', { type: 'video/mp4' });
    await expect(service.compressToWebp(videoFile)).rejects.toThrow(
      'Please upload an image cover (.jpg, .png, .webp) for the video thumbnail and place the video file in your Cloud Folder URL.',
    );
  });

  it('resizes images wider than 1000px proportionally and exports image/webp at 0.65 quality', async () => {
    const closeMock = vi.fn();
    globalThis.createImageBitmap = vi.fn().mockResolvedValue({
      width: 2400,
      height: 1200,
      close: closeMock,
    } as unknown as ImageBitmap);

    const largeBytes = new Uint8Array(1024 * 1024 * 2); // 2.0 MB
    const file = new File([largeBytes], 'Spring Loafers.PNG', { type: 'image/png' });

    const result = await service.compressToWebp(file);

    expect(result.width).toBe(1000);
    expect(result.height).toBe(500);
    expect(result.file.name).toBe('Spring Loafers.webp');
    expect(result.file.type).toBe('image/webp');
    expect(toBlobMock).toHaveBeenCalledWith(expect.any(Function), 'image/webp', 0.65);
    expect(drawImageMock).toHaveBeenCalledWith(expect.anything(), 0, 0, 1000, 500);
    expect(closeMock).toHaveBeenCalled();
    expect(result.summaryText).toBe('Compressed 2.0 MB → 120 KB (.webp)');
  });

  it('preserves original dimensions when image width is already <= 1000px', async () => {
    globalThis.createImageBitmap = vi.fn().mockResolvedValue({
      width: 800,
      height: 600,
      close: vi.fn(),
    } as unknown as ImageBitmap);

    const file = new File([new Uint8Array(50 * 1024)], 'lookbook.jpg', { type: 'image/jpeg' });
    const result = await service.compressToWebp(file);

    expect(result.width).toBe(800);
    expect(result.height).toBe(600);
    expect(result.file.name).toBe('lookbook.webp');
    expect(storageFromMock).not.toHaveBeenCalled();
    expect(uploadMock).not.toHaveBeenCalled();
    expect(getPublicUrlMock).not.toHaveBeenCalled();
    expect(removeMock).not.toHaveBeenCalled();
  });

  it('uploads an already-compressed file via uploadCompressedFile without re-compressing', async () => {
    const compressedBlob = new Blob([new Uint8Array(2048)], { type: 'image/webp' });
    const compressedFile = new File([compressedBlob], 'deferred-newsletter.webp', {
      type: 'image/webp',
    });
    const compressedResult: CompressedImageResult = {
      blob: compressedBlob,
      file: compressedFile,
      originalBytes: 1024 * 1024,
      compressedBytes: 2048,
      width: 1000,
      height: 1500,
      summaryText: 'Compressed 1.0 MB → 2 KB (.webp)',
    };

    const uploaded = await service.uploadCompressedFile(
      compressedResult,
      '2027-05-10',
      'newsletter',
    );

    expect(drawImageMock).not.toHaveBeenCalled();
    expect(toBlobMock).not.toHaveBeenCalled();
    expect(uploaded.storage_path).toMatch(/^2027-05-10\/newsletter\/.+\.webp$/);
    expect(uploaded.public_url).toContain(uploaded.storage_path);
    expect(uploaded.file_name).toBe('deferred-newsletter.webp');
    expect(uploaded.compression_info).toBe('Compressed 1.0 MB → 2 KB (.webp)');
    expect(uploadMock).toHaveBeenCalledWith(
      uploaded.storage_path,
      compressedFile,
      { contentType: 'image/webp', upsert: false },
    );
  });

  it('throws a clear error when uploadCompressedFile fails', async () => {
    uploadMock.mockResolvedValueOnce({ data: null, error: { message: 'Storage permission denied' } });
    const blob = new Blob([new Uint8Array(512)], { type: 'image/webp' });
    const compressed: CompressedImageResult = {
      blob,
      file: new File([blob], 'banner.webp', { type: 'image/webp' }),
      originalBytes: 4096,
      compressedBytes: 512,
      width: 600,
      height: 400,
      summaryText: 'Compressed 4 KB → 512 B (.webp)',
    };

    await expect(
      service.uploadCompressedFile(compressed, '2027-05-10', 'ads'),
    ).rejects.toThrow('Failed to upload image preview: Storage permission denied');
  });

  it('creates and revokes local blob preview URLs cleanly', async () => {
    const createSpy = vi
      .spyOn(URL, 'createObjectURL')
      .mockReturnValue('blob:https://palomo.test/mock-preview');
    const revokeSpy = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => undefined);

    const blob = new Blob([new Uint8Array(64)], { type: 'image/webp' });
    const url = await createLocalPreviewUrl(blob);
    expect(url).toBe('blob:https://palomo.test/mock-preview');
    expect(createSpy).toHaveBeenCalledWith(blob);

    revokeLocalPreviewUrl(url);
    expect(revokeSpy).toHaveBeenCalledWith('blob:https://palomo.test/mock-preview');

    revokeLocalPreviewUrl('https://cdn.palomo.test/remote.webp');
    expect(revokeSpy).toHaveBeenCalledTimes(1);
  });

  it('uploads compressed .webp media to dayDate/folder/uuid.webp and returns public metadata', async () => {
    globalThis.createImageBitmap = vi.fn().mockResolvedValue({
      width: 1600,
      height: 1600,
      close: vi.fn(),
    } as unknown as ImageBitmap);

    const file = new File([new Uint8Array(500 * 1024)], 'reel-cover.jpg', { type: 'image/jpeg' });
    const uploaded = await service.uploadCompressedMedia(file, '2027-03-01', 'meta', 'video');

    expect(uploaded.storage_path).toMatch(/^2027-03-01\/meta\/.+\.webp$/);
    expect(uploaded.public_url).toContain(uploaded.storage_path);
    expect(uploaded.file_name).toBe('reel-cover.webp');
    expect(uploaded.compression_info).toMatch(/^Compressed .+ → .+ \(\.webp\)$/);

    expect(uploadMock).toHaveBeenCalledWith(
      uploaded.storage_path,
      expect.any(File),
      { contentType: 'image/webp', upsert: false },
    );
  });

  it('throws a clear error when Supabase upload fails', async () => {
    globalThis.createImageBitmap = vi.fn().mockResolvedValue({
      width: 800,
      height: 800,
      close: vi.fn(),
    } as unknown as ImageBitmap);
    uploadMock.mockResolvedValueOnce({ data: null, error: { message: 'Bucket quota exceeded' } });

    const file = new File([new Uint8Array(1024)], 'ad.png', { type: 'image/png' });
    await expect(service.uploadCompressedMedia(file, '2027-04-01', 'ads', 'image')).rejects.toThrow(
      'Failed to upload image preview: Bucket quota exceeded',
    );
  });

  it('deletes storage objects, ignores empty paths and 404s, and throws on unexpected errors', async () => {
    await service.deleteMedia('   ');
    expect(removeMock).not.toHaveBeenCalled();

    await service.deleteMedia('2027-03-01/meta/item.webp');
    expect(removeMock).toHaveBeenCalledWith(['2027-03-01/meta/item.webp']);

    removeMock.mockResolvedValueOnce({
      data: null,
      error: { statusCode: '404', message: 'Object not found' },
    });
    await expect(service.deleteMedia('2027-03-01/meta/missing.webp')).resolves.toBeUndefined();

    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    removeMock.mockResolvedValueOnce({
      data: null,
      error: { statusCode: '500', message: 'Internal Storage Error' },
    });
    await expect(service.deleteMedia('2027-03-01/meta/locked.webp')).rejects.toThrow(
      'Failed to delete media: Internal Storage Error',
    );
  });
});
