'use client';

import React, { useState, useRef, useCallback } from 'react';
import { Camera, Upload, CheckCircle2, AlertCircle, Trash2, Loader2, RefreshCw } from 'lucide-react';
import { apiClient } from '@/lib/api-client';

interface PresignedUrlResponse {
  uploadUrl: string;
  publicUrl: string;
  key: string;
}

export interface PhotoUploaderProps {
  onUploadComplete: (publicUrl: string) => void;
  onPhotoRemoved?: () => void;
  currentPhotoUrl?: string;
  disabled?: boolean;
}

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10MB
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

export function PhotoUploader({
  onUploadComplete,
  onPhotoRemoved,
  currentPhotoUrl,
  disabled = false,
}: PhotoUploaderProps) {
  const [previewUrl, setPreviewUrl] = useState<string | null>(currentPhotoUrl || null);
  const [uploadedUrl, setUploadedUrl] = useState<string | null>(currentPhotoUrl || null);
  const [isUploading, setIsUploading] = useState<boolean>(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState<boolean>(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);

  const handleFile = useCallback(
    async (file: File) => {
      if (!file) return;

      // Validate MIME type
      if (!ALLOWED_MIME_TYPES.includes(file.type)) {
        setErrorMessage('Invalid file format. Only JPEG, PNG, and WebP images are permitted.');
        return;
      }

      // Validate file size
      if (file.size > MAX_FILE_SIZE_BYTES) {
        setErrorMessage('File size exceeds 10MB limit. Please provide a smaller image.');
        return;
      }

      setErrorMessage(null);
      setIsUploading(true);
      setUploadProgress(5);

      // Local preview
      const localPreview = URL.createObjectURL(file);
      setPreviewUrl(localPreview);

      try {
        // Step 1: Request presigned PUT URL from API
        const presignedRes = await apiClient.get<PresignedUrlResponse>(
          `/api/media/presigned-url?filename=${encodeURIComponent(file.name)}&mime=${encodeURIComponent(file.type)}`,
        );

        setUploadProgress(25);

        // Step 2: Upload file directly to Cloudflare R2 with progress tracking
        await new Promise<void>((resolve, reject) => {
          const xhr = new XMLHttpRequest();
          xhr.open('PUT', presignedRes.uploadUrl);
          xhr.setRequestHeader('Content-Type', file.type);

          xhr.upload.onprogress = (event) => {
            if (event.lengthComputable) {
              const percent = Math.round((event.loaded / event.total) * 70) + 25; // Scale to 25-95%
              setUploadProgress(percent);
            }
          };

          xhr.onload = () => {
            if (xhr.status >= 200 && xhr.status < 300) {
              setUploadProgress(100);
              resolve();
            } else {
              reject(new Error(`Storage provider returned status ${xhr.status}`));
            }
          };

          xhr.onerror = () => reject(new Error('Network error occurred during image upload'));
          xhr.onabort = () => reject(new Error('Image upload was aborted'));

          xhr.send(file);
        });

        // Step 3: Successfully uploaded
        setUploadedUrl(presignedRes.publicUrl);
        setPreviewUrl(presignedRes.publicUrl);
        onUploadComplete(presignedRes.publicUrl);
      } catch (err: any) {
        setErrorMessage(err?.message || 'Failed to upload photo. Please check your connection and retry.');
        setPreviewUrl(null);
        setUploadedUrl(null);
      } finally {
        setIsUploading(false);
      }
    },
    [onUploadComplete],
  );

  const handleInputChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) {
      handleFile(file);
    }
  };

  const handleDrop = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragOver(false);
    if (disabled || isUploading) return;

    const file = event.dataTransfer.files?.[0];
    if (file) {
      handleFile(file);
    }
  };

  const handleDragOver = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!disabled && !isUploading) {
      setIsDragOver(true);
    }
  };

  const handleDragLeave = (event: React.DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragOver(false);
  };

  const handleRemove = () => {
    setPreviewUrl(null);
    setUploadedUrl(null);
    setErrorMessage(null);
    setUploadProgress(0);
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (cameraInputRef.current) cameraInputRef.current.value = '';
    onPhotoRemoved?.();
  };

  return (
    <div className="w-full space-y-3">
      {/* Hidden File Inputs */}
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleInputChange}
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        disabled={disabled || isUploading}
      />
      <input
        type="file"
        ref={cameraInputRef}
        onChange={handleInputChange}
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        className="hidden"
        disabled={disabled || isUploading}
      />

      {/* Error Banner */}
      {errorMessage && (
        <div className="flex items-start gap-2.5 p-3 text-xs bg-red-50 border border-red-200 text-red-700 rounded-md">
          <AlertCircle className="w-4 h-4 flex-shrink-0 mt-0.5" />
          <div className="flex-1">
            <span className="font-semibold">Upload Error:</span> {errorMessage}
          </div>
          <button
            type="button"
            onClick={() => setErrorMessage(null)}
            className="text-red-500 hover:text-red-800 text-xs font-semibold px-1"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Uploaded / Preview State */}
      {previewUrl ? (
        <div className="border border-slate-200 rounded-lg p-3 bg-white space-y-3">
          <div className="relative aspect-[4/3] w-full max-h-64 rounded-md overflow-hidden bg-slate-100 border border-slate-200 flex items-center justify-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={previewUrl}
              alt="Uploaded Form 34A ballot tally sheet"
              className="w-full h-full object-contain"
            />

            {isUploading && (
              <div className="absolute inset-0 bg-white/80 backdrop-blur-xs flex flex-col items-center justify-center p-4">
                <Loader2 className="w-7 h-7 text-blue-600 animate-spin mb-2" />
                <span className="text-xs font-semibold text-slate-700">Uploading to secure storage...</span>
                <span className="text-xs font-mono tabular-nums text-slate-500 mt-1">
                  {uploadProgress}%
                </span>
                <div className="w-48 bg-slate-200 rounded-full h-1.5 mt-2 overflow-hidden">
                  <div
                    className="bg-blue-600 h-1.5 rounded-full transition-all duration-300"
                    style={{ width: `${uploadProgress}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-1.5 text-emerald-700 font-medium">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
              <span>Tally sheet photo ready</span>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={disabled || isUploading}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 rounded border border-slate-200 min-h-[36px] transition-colors"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>Replace</span>
              </button>

              <button
                type="button"
                onClick={handleRemove}
                disabled={disabled || isUploading}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-600 hover:bg-red-50 rounded border border-red-200 min-h-[36px] transition-colors"
              >
                <Trash2 className="w-3.5 h-3.5" />
                <span>Remove</span>
              </button>
            </div>
          </div>
        </div>
      ) : (
        /* Dropzone / Upload Action State */
        <div
          onDrop={handleDrop}
          onDragOver={handleDragOver}
          onDragLeave={handleDragLeave}
          className={`border-2 border-dashed rounded-lg p-6 bg-white transition-colors text-center ${
            isDragOver
              ? 'border-blue-500 bg-blue-50/30'
              : 'border-slate-200 hover:border-slate-300'
          }`}
        >
          <div className="flex flex-col items-center justify-center space-y-3">
            <div className="p-3 bg-slate-50 border border-slate-200 rounded-full text-slate-600">
              <Upload className="w-6 h-6 text-blue-600" />
            </div>

            <div className="space-y-1">
              <p className="text-sm font-semibold text-slate-800">
                Official Tally Sheet Photo (Form 34A)
              </p>
              <p className="text-xs text-slate-500 max-w-xs mx-auto">
                Capture or upload a clear, legible photograph of the signed polling station result sheet.
              </p>
            </div>

            {/* Mobile / Desktop Action Buttons */}
            <div className="flex flex-wrap items-center justify-center gap-2 pt-2">
              <button
                type="button"
                onClick={() => cameraInputRef.current?.click()}
                disabled={disabled || isUploading}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-white bg-blue-600 hover:bg-blue-700 active:bg-blue-800 rounded-md min-h-[44px] transition-colors disabled:opacity-50"
              >
                <Camera className="w-4 h-4" />
                <span>Take Photo</span>
              </button>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={disabled || isUploading}
                className="inline-flex items-center justify-center gap-2 px-4 py-2 text-sm font-medium text-slate-700 hover:text-slate-900 bg-slate-50 hover:bg-slate-100 rounded-md border border-slate-200 min-h-[44px] transition-colors disabled:opacity-50"
              >
                <Upload className="w-4 h-4 text-slate-500" />
                <span>Choose File</span>
              </button>
            </div>

            <p className="text-[11px] text-slate-400 font-mono">
              Accepted: JPEG, PNG, WebP (Max 10MB)
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
