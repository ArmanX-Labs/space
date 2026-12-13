import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  getThumbnailEndpointUrl,
  getPreviewSource,
  isTauri,
  prepareDesktopThumbnail,
  saveThumbnailBytes,
} from './api';
import {
  generateThumbnailBytesFromSource,
  getCachedThumb,
  getThumbCacheKey,
  invalidateCachedThumb,
  isThumbnailCandidate,
  runWithDesktopThumbSlot,
  runWithThumbSlot,
  setCachedThumb,
} from './thumbnail';

const MAX_LAZY_CLIENT_BYTES = {
  image: 35 * 1024 * 1024,
  pdf: 15 * 1024 * 1024,
  video: 30 * 1024 * 1024,
};

function isNodeNearViewport(node, rootEl, margin = 360) {
  const rect = node.getBoundingClientRect();
  if (rect.width === 0 && rect.height === 0) return false;
  const bounds = rootEl
    ? rootEl.getBoundingClientRect()
    : { top: 0, bottom: window.innerHeight, left: 0, right: window.innerWidth };
  return (
    rect.bottom >= bounds.top - margin &&
    rect.top <= bounds.bottom + margin &&
    rect.right >= bounds.left - margin &&
    rect.left <= bounds.right + margin
  );
}

function FileThumbnailInner({ file, kind, variant, fallbackIcon }) {
  const fileId = file?.id;
  const fileName = file?.name;
  const fileSize = file?.size;
  const cacheKey = getThumbCacheKey(fileId, fileSize, fileName);
  const initialCached = getCachedThumb(cacheKey);

  const hostRef = useRef(null);
  const attemptedLazyRef = useRef(false);

  const [inView, setInView] = useState(
    Boolean(initialCached) || typeof IntersectionObserver === 'undefined'
  );
  const [thumbSrc, setThumbSrc] = useState(() => {
    if (initialCached) return initialCached.src;
    if (!isTauri() && typeof IntersectionObserver === 'undefined' && fileId) {
      return getThumbnailEndpointUrl(fileId, fileName);
    }
    return null;
  });
  const [imgLoaded, setImgLoaded] = useState(Boolean(initialCached));
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (inView) return undefined;
    const node = hostRef.current;
    if (!node) return undefined;

    const rootEl = node.closest('.file-list-body, .view-stage, .main-content') || null;
    let disposed = false;

    const activate = () => {
      if (disposed) return;
      disposed = true;
      setInView(true);
      if (!isTauri() && fileId) {
        setThumbSrc((prev) => prev || getThumbnailEndpointUrl(fileId, fileName));
      }
      observer?.disconnect();
    };

    const observer =
      typeof IntersectionObserver !== 'undefined'
        ? new IntersectionObserver(
            (entries) => {
              if (entries.some((e) => e.isIntersecting)) {
                activate();
              }
            },
            { root: rootEl, rootMargin: '360px' }
          )
        : null;

    if (observer) {
      observer.observe(node);
    }

    // Immediate post-paint check so items already in view never stall behind transition frames
    const rafId = requestAnimationFrame(() => {
      if (!disposed && isNodeNearViewport(node, rootEl, 360)) {
        activate();
      }
    });

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      observer?.disconnect();
    };
  }, [inView, fileId, fileName]);

  const tryLazyClientThumb = useCallback(async () => {
    if (attemptedLazyRef.current || !kind || !fileId) {
      setFailed(true);
      return;
    }
    attemptedLazyRef.current = true;

    const maxBytes = MAX_LAZY_CLIENT_BYTES[kind] || 15 * 1024 * 1024;
    if (typeof fileSize === 'number' && fileSize > maxBytes) {
      setFailed(true);
      return;
    }

    try {
      const bytes = await runWithThumbSlot(async () => {
        const preview = await getPreviewSource(fileId, fileName);
        if (!preview?.url) return null;
        return await generateThumbnailBytesFromSource(preview.url, fileName);
      });

      if (!bytes || bytes.length === 0) {
        setFailed(true);
        return;
      }

      await saveThumbnailBytes(fileId, bytes).catch(() => {});
      const blobUrl = URL.createObjectURL(new Blob([bytes], { type: 'image/jpeg' }));
      setCachedThumb(cacheKey, blobUrl, true);
      setThumbSrc(blobUrl);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, [kind, fileId, fileName, fileSize, cacheKey]);

  useEffect(() => {
    if (!inView || !isTauri() || !fileId || thumbSrc || failed) return undefined;
    let cancelled = false;

    const resolveDesktopThumb = async () => {
      try {
        const url = await runWithDesktopThumbSlot(() =>
          prepareDesktopThumbnail(fileId, fileName)
        );
        if (!cancelled) {
          setCachedThumb(cacheKey, url, false);
          setThumbSrc(url);
        }
      } catch {
        if (!cancelled) {
          await tryLazyClientThumb();
        }
      }
    };

    resolveDesktopThumb();
    return () => {
      cancelled = true;
    };
  }, [inView, fileId, fileName, thumbSrc, failed, cacheKey, tryLazyClientThumb]);

  const handleImgLoad = () => {
    setImgLoaded(true);
    if (cacheKey && thumbSrc && !thumbSrc.startsWith('blob:')) {
      setCachedThumb(cacheKey, thumbSrc, false);
    }
  };

  const handleImgError = () => {
    invalidateCachedThumb(cacheKey, thumbSrc);
    setImgLoaded(false);
    if (!attemptedLazyRef.current) {
      tryLazyClientThumb();
    } else {
      setFailed(true);
    }
  };

  if (failed || !thumbSrc) {
    return (
      <div
        ref={hostRef}
        className={variant === 'row' ? 'list-icon' : 'file-icon'}
      >
        {fallbackIcon}
      </div>
    );
  }

  if (variant === 'row') {
    return (
      <div ref={hostRef} className="list-thumb-box">
        {!imgLoaded && <div className="thumb-fallback-layer">{fallbackIcon}</div>}
        <img
          src={thumbSrc}
          alt={file.name}
          decoding="async"
          className={`list-thumb-img ${kind === 'pdf' ? 'is-pdf' : ''} ${imgLoaded ? 'is-loaded' : ''}`}
          onLoad={handleImgLoad}
          onError={handleImgError}
        />
      </div>
    );
  }

  return (
    <div ref={hostRef} className="file-thumb-frame">
      {!imgLoaded && <div className="thumb-fallback-layer">{fallbackIcon}</div>}
      <img
        src={thumbSrc}
        alt={file.name}
        decoding="async"
        className={`file-thumb-img ${kind === 'pdf' ? 'is-pdf' : ''} ${imgLoaded ? 'is-loaded' : ''}`}
        onLoad={handleImgLoad}
        onError={handleImgError}
      />
      {(kind === 'video' || kind === 'pdf') && (
        <span className="file-thumb-badge">{kind === 'video' ? 'VIDEO' : 'PDF'}</span>
      )}
    </div>
  );
}

export default function FileThumbnail({ file, variant = 'card', fallbackIcon }) {
  const kind = file?.node_type === 'Directory' || file?.isUploading
    ? null
    : isThumbnailCandidate(file?.name);

  if (!kind) {
    return (
      <div
        className={
          variant === 'row'
            ? `list-icon ${file?.node_type === 'Directory' ? 'is-folder' : ''}`
            : `file-icon ${file?.node_type === 'Directory' ? 'is-folder' : ''}`
        }
      >
        {fallbackIcon}
      </div>
    );
  }

  return (
    <FileThumbnailInner
      key={`${file?.id || file?.name}-${file?.size || 0}`}
      file={file}
      kind={kind}
      variant={variant}
      fallbackIcon={fallbackIcon}
    />
  );
}
