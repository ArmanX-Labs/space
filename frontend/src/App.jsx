import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import {
  Folder,
  File,
  FileText,
  FileImage,
  FileUp,
  FolderPlus,
  Image as ImageIcon,
  Film,
  Music,
  Trash2,
  Plus,
  ChevronLeft,
  ChevronRight,
  LogOut,
  Pencil,
  FolderInput,
  RotateCcw,
  Search,
  X,
  Download,
  ExternalLink,
  RefreshCw,
  LayoutGrid,
  List,
} from 'lucide-react';
import {
  listDirectory,
  createFolder,
  deleteItem,
  renameItem,
  moveItem,
  listFolders,
  listTrash,
  restoreItem,
  deletePermanently,
  emptyTrash,
  syncNow,
  openFile,
  downloadFile,
  getPreviewSource,
  isTauri,
  uploadPhysicalFile,
  checkAuthStatus,
  logout,
} from './api';
import Login from './Login';
import PdfPreview from './PdfPreview';
import FileThumbnail from './FileThumbnail';
import { clearThumbnailCache } from './thumbnail';
import './App.css';

const EASE_OUT_EXPO = [0.22, 1, 0.36, 1];

export default function App() {
  const [isAuthorized, setIsAuthorized] = useState(null);
  const [activeView, setActiveView] = useState('files'); // 'files' | 'trash'
  const [viewMode, setViewMode] = useState(
    () => localStorage.getItem('space_view_mode') || localStorage.getItem('flyte_view_mode') || 'grid'
  );
  const [currentPath, setCurrentPath] = useState('/');
  const [files, setFiles] = useState([]);
  const [loadingList, setLoadingList] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadStatusText, setUploadStatusText] = useState('');
  const [syncing, setSyncing] = useState(false);
  const [syncVersion, setSyncVersion] = useState(0);
  const [dragOver, setDragOver] = useState(false);

  // Modals
  const [isFolderModalOpen, setIsFolderModalOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');

  const [renameTarget, setRenameTarget] = useState(null);
  const [renameValue, setRenameValue] = useState('');

  const [moveTarget, setMoveTarget] = useState(null);
  const [availableFolders, setAvailableFolders] = useState([]);
  const [selectedDestPath, setSelectedDestPath] = useState('/');

  const [permDeleteTarget, setPermDeleteTarget] = useState(null);
  const [isEmptyTrashModalOpen, setIsEmptyTrashModalOpen] = useState(false);
  const [deleteRemoteChecked, setDeleteRemoteChecked] = useState(true);
  const [busyAction, setBusyAction] = useState(false);

  // Preview Modal
  const [previewFile, setPreviewFile] = useState(null);
  const [previewState, setPreviewState] = useState({ loading: false, error: '', data: null });
  const [downloadingPreview, setDownloadingPreview] = useState(false);

  // Toasts & FAB
  const [toasts, setToasts] = useState([]);
  const [isFabOpen, setIsFabOpen] = useState(false);
  const fileInputRef = useRef(null);
  const photoInputRef = useRef(null);
  const searchInputRef = useRef(null);
  const mainContentRef = useRef(null);
  const syncInFlightRef = useRef(false);
  const lastSyncAtRef = useRef(0);

  const showToast = useCallback((message, type = 'success') => {
    const id = `${Date.now()}-${Math.random()}`;
    setToasts((prev) => [...prev, { id, message, type }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3500);
  }, []);

  const handleSessionError = useCallback((e) => {
    const msg = String(e?.message || e || '');
    if (
      e?.status === 401 ||
      msg.includes('Not logged in') ||
      msg.includes('Invalid session') ||
      msg.includes('Missing token')
    ) {
      localStorage.removeItem('space_token');
      localStorage.removeItem('flyte_token');
      localStorage.removeItem('mycloud_token');
      setIsAuthorized(false);
      return true;
    }
    return false;
  }, []);

  const refreshView = useCallback(async () => {
    try {
      const data = activeView === 'trash'
        ? await listTrash()
        : await listDirectory(currentPath);
      setFiles(data);
    } catch (e) {
      console.error(e);
      handleSessionError(e);
    }
  }, [activeView, currentPath, handleSessionError]);

  const doUpload = useCallback(async (sourcePath, fileObj, fileName) => {
    const tempId = `temp-${fileName}-${Date.now()}`;
    setUploading(true);
    setUploadStatusText('Uploading...');
    setFiles((prev) => [
      ...prev,
      {
        name: fileName,
        size: fileObj?.size || 0,
        node_type: 'File',
        isUploading: true,
        uploadLabel: 'Uploading...',
        id: tempId,
      },
    ]);
    try {
      await uploadPhysicalFile(sourcePath, fileObj, fileName, currentPath, (prog) => {
        const label = prog?.stage === 'syncing'
          ? 'Saving to Telegram...'
          : `Uploading ${prog?.percent ?? 0}%`;
        setUploadStatusText(label);
        setFiles((prev) =>
          prev.map((item) => (item.id === tempId ? { ...item, uploadLabel: label } : item))
        );
      });
      showToast(`Uploaded "${fileName}"`);
      await refreshView();
    } catch (e) {
      if (!handleSessionError(e)) {
        showToast(`Upload failed: ${e?.message || e}`, 'error');
      }
      await refreshView();
    } finally {
      setUploading(false);
      setUploadStatusText('');
    }
  }, [currentPath, handleSessionError, refreshView, showToast]);

  useEffect(() => {
    const token =
      localStorage.getItem('space_token') ||
      localStorage.getItem('flyte_token') ||
      localStorage.getItem('mycloud_token') ||
      '';
    checkAuthStatus(token)
      .then((authorized) => setIsAuthorized(authorized))
      .catch((err) => {
        console.error(err);
        setIsAuthorized(false);
      });
  }, []);

  useEffect(() => {
    if (!isAuthorized) return;
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) setLoadingList(true);
    });
    const fetcher = activeView === 'trash'
      ? listTrash()
      : listDirectory(currentPath);

    fetcher
      .then((data) => {
        if (!cancelled) {
          setFiles(data);
          setLoadingList(false);
        }
      })
      .catch((e) => {
        if (cancelled) return;
        setLoadingList(false);
        console.error(e);
        handleSessionError(e);
      });

    return () => {
      cancelled = true;
    };
  }, [isAuthorized, activeView, currentPath, syncVersion, handleSessionError]);

  const runAutoSync = useCallback(async (force = false) => {
    if (syncInFlightRef.current) return;
    const now = Date.now();
    if (!force && now - lastSyncAtRef.current < 20000) return;

    syncInFlightRef.current = true;
    setSyncing(true);
    try {
      const report = await syncNow();
      lastSyncAtRef.current = Date.now();
      if (report?.localChanged) {
        setSyncVersion((v) => v + 1);
      }
    } catch (e) {
      console.error('Automatic metadata sync error:', e);
      handleSessionError(e);
    } finally {
      syncInFlightRef.current = false;
      setSyncing(false);
    }
  }, [handleSessionError]);

  useEffect(() => {
    if (!isAuthorized) return undefined;
    let cancelled = false;
    Promise.resolve().then(() => {
      if (!cancelled) runAutoSync(true);
    });

    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        runAutoSync(false);
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
    };
  }, [isAuthorized, runAutoSync]);

  useEffect(() => {
    if (!isAuthorized || activeView !== 'files') return;
    let unlistenPromise = null;

    if (window.__TAURI__ && window.__TAURI__.event && window.__TAURI__.path) {
      unlistenPromise = window.__TAURI__.event.listen('tauri://file-drop', async (event) => {
        const filePaths = event.payload || [];
        for (const filePath of filePaths) {
          const name = await window.__TAURI__.path.basename(filePath);
          doUpload(filePath, null, name);
        }
      });
    }

    return () => {
      if (unlistenPromise) {
        unlistenPromise
          .then((unlisten) => {
            if (unlisten) unlisten();
          })
          .catch((e) => console.error('Failed to unlisten:', e));
      }
    };
  }, [isAuthorized, activeView, doUpload]);

  // Keyboard shortcuts: Escape closes modals/FAB, Cmd+K / '/' focuses Search
  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (previewFile) setPreviewFile(null);
        else if (isFolderModalOpen) setIsFolderModalOpen(false);
        else if (renameTarget) setRenameTarget(null);
        else if (moveTarget) setMoveTarget(null);
        else if (permDeleteTarget && !busyAction) setPermDeleteTarget(null);
        else if (isEmptyTrashModalOpen && !busyAction) setIsEmptyTrashModalOpen(false);
        else if (isFabOpen) setIsFabOpen(false);
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (
        e.key === '/' &&
        document.activeElement?.tagName !== 'INPUT' &&
        document.activeElement?.tagName !== 'TEXTAREA'
      ) {
        e.preventDefault();
        searchInputRef.current?.focus();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [previewFile, isFolderModalOpen, renameTarget, moveTarget, permDeleteTarget, isEmptyTrashModalOpen, busyAction, isFabOpen]);

  const navigateToPath = useCallback((nextPath) => {
    setIsFabOpen(false);
    if (nextPath === currentPath) return;
    setFiles([]);
    setLoadingList(true);
    setCurrentPath(nextPath);
    mainContentRef.current?.scrollTo({ top: 0, behavior: 'instant' });
  }, [currentPath]);

  const switchActiveView = useCallback((nextView) => {
    setIsFabOpen(false);
    setSearchQuery('');
    if (nextView === activeView) return;
    setFiles([]);
    setLoadingList(true);
    setActiveView(nextView);
    mainContentRef.current?.scrollTo({ top: 0, behavior: 'instant' });
  }, [activeView]);

  const changeViewMode = (mode) => {
    setViewMode(mode);
    localStorage.setItem('space_view_mode', mode);
  };

  const breadcrumbs = useMemo(() => {
    const parts = currentPath.split('/').filter(Boolean);
    return parts.map((segment, idx) => ({
      label: segment,
      path: '/' + parts.slice(0, idx + 1).join('/'),
    }));
  }, [currentPath]);

  const filteredFiles = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return files;
    return files.filter((f) => f.name.toLowerCase().includes(q));
  }, [files, searchQuery]);

  const itemVirtualPath = (fileName) => (
    currentPath === '/' ? `/${fileName}` : `${currentPath}/${fileName}`
  );

  const formatBytes = (bytes) => {
    if (!+bytes) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
  };

  const formatDate = (iso) => {
    if (!iso) return '';
    try {
      return new Date(iso).toLocaleDateString(undefined, { month: 'short', day: 'numeric', year: 'numeric' });
    } catch {
      return '';
    }
  };

  const getIcon = (node, small = false) => {
    const size = small ? 17 : 24;
    if (node.node_type === 'Directory') {
      return <Folder size={size} color="#8ab4f8" strokeWidth={1.75} />;
    }
    const ext = node.name.split('.').pop().toLowerCase();
    if (['jpg', 'png', 'gif', 'jpeg', 'webp', 'heic', 'svg'].includes(ext)) {
      return <FileImage size={size} color="#c4b5fd" strokeWidth={1.65} />;
    }
    if (['mp4', 'm4v', 'mov', 'webm', 'mkv'].includes(ext)) {
      return <Film size={size} color="#6ee7b7" strokeWidth={1.65} />;
    }
    if (['mp3', 'm4a', 'wav', 'ogg', 'aac'].includes(ext)) {
      return <Music size={size} color="#fcd34d" strokeWidth={1.65} />;
    }
    if (['txt', 'md', 'pdf', 'json', 'csv'].includes(ext)) {
      return <FileText size={size} color="#93c5fd" strokeWidth={1.65} />;
    }
    return <File size={size} color="rgba(226, 232, 240, 0.72)" strokeWidth={1.65} />;
  };

  const handleUploadFileClick = async () => {
    setIsFabOpen(false);
    if (window.__TAURI__ && window.__TAURI__.dialog) {
      try {
        const selected = await window.__TAURI__.dialog.open({ multiple: true });
        if (selected) {
          const paths = Array.isArray(selected) ? selected : [selected];
          for (const p of paths) {
            const name = await window.__TAURI__.path.basename(p);
            await doUpload(p, null, name);
          }
        }
      } catch (e) {
        console.error(e);
        showToast(e?.message || String(e), 'error');
      }
    } else {
      fileInputRef.current?.click();
    }
  };

  const handleUploadPhotoClick = async () => {
    setIsFabOpen(false);
    if (window.__TAURI__ && window.__TAURI__.dialog) {
      try {
        const selected = await window.__TAURI__.dialog.open({
          multiple: true,
          filters: [
            {
              name: 'Photos',
              extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'heic', 'heif', 'bmp', 'svg'],
            },
          ],
        });
        if (selected) {
          const paths = Array.isArray(selected) ? selected : [selected];
          for (const p of paths) {
            const name = await window.__TAURI__.path.basename(p);
            await doUpload(p, null, name);
          }
        }
      } catch (e) {
        console.error(e);
        showToast(e?.message || String(e), 'error');
      }
    } else {
      photoInputRef.current?.click();
    }
  };

  const handleNewFolderClick = () => {
    setIsFabOpen(false);
    setNewFolderName('');
    setIsFolderModalOpen(true);
  };

  const handleWebFileChange = async (e) => {
    const selected = Array.from(e.target.files || []);
    e.target.value = '';
    for (const file of selected) {
      await doUpload(null, file, file.name);
    }
  };

  const handleWebDrop = async (e) => {
    e.preventDefault();
    setDragOver(false);
    if (activeView !== 'files' || window.__TAURI__) return;
    const dropped = Array.from(e.dataTransfer?.files || []);
    for (const file of dropped) {
      await doUpload(null, file, file.name);
    }
  };

  const handleConfirmCreateFolder = async (e) => {
    e.preventDefault();
    const name = newFolderName.trim();
    if (!name) return;
    try {
      await createFolder(itemVirtualPath(name));
      setIsFolderModalOpen(false);
      setNewFolderName('');
      showToast(`Created folder "${name}"`);
      await refreshView();
    } catch (err) {
      showToast(err?.message || String(err), 'error');
    }
  };

  const openRenameModal = (e, file) => {
    e.stopPropagation();
    setRenameTarget(file);
    setRenameValue(file.name);
  };

  const handleConfirmRename = async (e) => {
    e.preventDefault();
    if (!renameTarget) return;
    const nextName = renameValue.trim();
    if (!nextName) return;
    try {
      await renameItem(itemVirtualPath(renameTarget.name), nextName);
      setRenameTarget(null);
      showToast(`Renamed to "${nextName}"`);
      await refreshView();
    } catch (err) {
      showToast(err?.message || String(err), 'error');
    }
  };

  const openMoveModal = async (e, file) => {
    e.stopPropagation();
    try {
      const folders = await listFolders();
      const sourcePath = itemVirtualPath(file.name);
      const validFolders = folders.filter((f) => {
        if (file.node_type !== 'Directory') return true;
        return f.path !== sourcePath && !f.path.startsWith(`${sourcePath}/`);
      });
      setAvailableFolders(validFolders);
      setSelectedDestPath(currentPath);
      setMoveTarget(file);
    } catch (err) {
      showToast(err?.message || String(err), 'error');
    }
  };

  const handleConfirmMove = async (e) => {
    e.preventDefault();
    if (!moveTarget) return;
    try {
      await moveItem(itemVirtualPath(moveTarget.name), selectedDestPath);
      setMoveTarget(null);
      showToast(`Moved "${moveTarget.name}"`);
      await refreshView();
    } catch (err) {
      showToast(err?.message || String(err), 'error');
    }
  };

  const handleMoveToTrash = async (e, file) => {
    e.stopPropagation();
    try {
      await deleteItem(itemVirtualPath(file.name));
      showToast(`Moved "${file.name}" to Trash`);
      await refreshView();
    } catch (err) {
      showToast(err?.message || String(err), 'error');
    }
  };

  const handleRestore = async (e, file) => {
    e.stopPropagation();
    try {
      await restoreItem(file.id);
      showToast(`Restored "${file.name}"`);
      await refreshView();
    } catch (err) {
      showToast(err?.message || String(err), 'error');
    }
  };

  const handleConfirmPermanentDelete = async () => {
    if (!permDeleteTarget) return;
    setBusyAction(true);
    try {
      await deletePermanently(permDeleteTarget.id, deleteRemoteChecked);
      showToast(`Permanently deleted "${permDeleteTarget.name}"`);
      setPermDeleteTarget(null);
      await refreshView();
    } catch (err) {
      showToast(err?.message || String(err), 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleConfirmEmptyTrash = async () => {
    setBusyAction(true);
    try {
      await emptyTrash(deleteRemoteChecked);
      showToast('Trash emptied');
      setIsEmptyTrashModalOpen(false);
      await refreshView();
    } catch (err) {
      showToast(err?.message || String(err), 'error');
    } finally {
      setBusyAction(false);
    }
  };

  const handleFileClick = async (file) => {
    if (file.isUploading || activeView === 'trash') return;
    if (file.node_type === 'Directory') {
      navigateToPath(itemVirtualPath(file.name));
      return;
    }

    setPreviewFile(file);
    setPreviewState({ loading: true, error: '', data: null });
    try {
      const data = await getPreviewSource(file.id, file.name);
      setPreviewState({ loading: false, error: '', data });
    } catch (err) {
      setPreviewState({
        loading: false,
        error: err?.message || String(err),
        data: null,
      });
    }
  };

  const handleDownloadPreview = async () => {
    if (!previewFile) return;
    setDownloadingPreview(true);
    try {
      const ok = await downloadFile(previewFile.id, previewFile.name);
      if (ok) {
        showToast(isTauri() ? `Saved "${previewFile.name}"` : `Downloaded "${previewFile.name}"`);
      }
    } catch (err) {
      showToast(`Download failed: ${err?.message || err}`, 'error');
    } finally {
      setDownloadingPreview(false);
    }
  };

  const handleOpenExternal = async () => {
    if (!previewFile) return;
    try {
      await openFile(previewFile.id, previewFile.name);
    } catch (err) {
      showToast(`Could not open file: ${err?.message || err}`, 'error');
    }
  };

  const handleBack = () => {
    const segments = currentPath.split('/').filter((p) => p.length > 0);
    segments.pop();
    navigateToPath(segments.length > 0 ? `/${segments.join('/')}` : '/');
  };

  const handleLogout = async () => {
    await logout();
    clearThumbnailCache();
    setFiles([]);
    setCurrentPath('/');
    setActiveView('files');
    setIsFabOpen(false);
    setIsAuthorized(false);
  };

  const renderCardActions = (file) => {
    if (file.isUploading) return null;
    if (activeView === 'files') {
      return (
        <>
          <button
            className="card-action-btn"
            title="Rename"
            onClick={(e) => openRenameModal(e, file)}
          >
            <Pencil size={13} />
          </button>
          <button
            className="card-action-btn"
            title="Move"
            onClick={(e) => openMoveModal(e, file)}
          >
            <FolderInput size={13} />
          </button>
          <button
            className="card-action-btn danger"
            title="Move to Trash"
            onClick={(e) => handleMoveToTrash(e, file)}
          >
            <Trash2 size={13} />
          </button>
        </>
      );
    }
    return (
      <>
        <button
          className="card-action-btn restore"
          title="Restore"
          onClick={(e) => handleRestore(e, file)}
        >
          <RotateCcw size={13} />
        </button>
        <button
          className="card-action-btn danger"
          title="Delete Forever"
          onClick={(e) => {
            e.stopPropagation();
            setDeleteRemoteChecked(true);
            setPermDeleteTarget(file);
          }}
        >
          <Trash2 size={13} />
        </button>
      </>
    );
  };

  if (isAuthorized === null) {
    return (
      <div style={{ display: 'flex', height: '100%', alignItems: 'center', justifyContent: 'center', color: 'var(--text-secondary)', fontSize: '0.9rem' }}>
        Connecting to Space...
      </div>
    );
  }

  if (isAuthorized === false) {
    return <Login onLoginSuccess={() => setIsAuthorized(true)} />;
  }

  return (
    <div className="app-container">
      <div className="sidebar">
        <div className="logo">
          <div className="logo-badge">
            <img src="/logo-256.png" alt="Space" />
          </div>
          <div className="logo-text">
            <span className="logo-title">Space</span>
            <span className="logo-sub">Personal Cloud</span>
          </div>
        </div>

        <div className="nav-group">
          <div
            className={`nav-item ${activeView === 'files' ? 'active' : ''}`}
            onClick={() => switchActiveView('files')}
          >
            {activeView === 'files' && (
              <motion.div
                layoutId="sidebarActivePill"
                className="nav-active-pill"
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
              />
            )}
            <Folder size={18} />
            <span>All Files</span>
          </div>

          <div
            className={`nav-item ${activeView === 'trash' ? 'active' : ''}`}
            onClick={() => switchActiveView('trash')}
          >
            {activeView === 'trash' && (
              <motion.div
                layoutId="sidebarActivePill"
                className="nav-active-pill"
                transition={{ type: 'spring', stiffness: 420, damping: 32 }}
              />
            )}
            <Trash2 size={18} />
            <span>Trash</span>
          </div>
        </div>

        <div className="nav-item nav-logout" onClick={handleLogout}>
          <LogOut size={18} />
          <span>Log Out</span>
        </div>
      </div>

      <div
        ref={mainContentRef}
        className={`main-content ${dragOver ? 'drag-over' : ''}`}
        onDragOver={(e) => {
          if (activeView === 'files' && !window.__TAURI__) {
            e.preventDefault();
            setDragOver(true);
          }
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={handleWebDrop}
      >
        <div className="header">
          <div className="path-bar">
            {activeView === 'files' && currentPath !== '/' && (
              <button className="icon-btn" onClick={handleBack} title="Back">
                <ChevronLeft size={18} />
              </button>
            )}

            {activeView === 'trash' ? (
              <div className="breadcrumbs">
                <span className="crumb-btn current" style={{ cursor: 'default' }}>Trash</span>
              </div>
            ) : (
              <div className="breadcrumbs">
                <button
                  type="button"
                  className={`crumb-btn ${breadcrumbs.length === 0 ? 'current' : ''}`}
                  onClick={() => navigateToPath('/')}
                >
                  My Files
                </button>
                {breadcrumbs.map((crumb, idx) => (
                  <React.Fragment key={crumb.path}>
                    <ChevronRight size={14} className="crumb-sep" />
                    <button
                      type="button"
                      className={`crumb-btn ${idx === breadcrumbs.length - 1 ? 'current' : ''}`}
                      onClick={() => navigateToPath(crumb.path)}
                    >
                      {crumb.label}
                    </button>
                  </React.Fragment>
                ))}
              </div>
            )}
          </div>

          <div className="actions">
            <div className="search-box">
              <Search size={14} color="var(--text-muted)" />
              <input
                ref={searchInputRef}
                type="text"
                placeholder="Search..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
              />
              {searchQuery ? (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: 0, display: 'flex' }}
                >
                  <X size={13} />
                </button>
              ) : (
                <span className="kbd-hint">/</span>
              )}
            </div>

            <div className="segmented-control" title="Switch layout">
              <button
                type="button"
                className={`seg-btn ${viewMode === 'grid' ? 'active' : ''}`}
                onClick={() => changeViewMode('grid')}
                title="Grid view"
              >
                {viewMode === 'grid' && (
                  <motion.div
                    layoutId="viewModePill"
                    className="seg-pill"
                    transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                  />
                )}
                <LayoutGrid size={14} />
              </button>
              <button
                type="button"
                className={`seg-btn ${viewMode === 'list' ? 'active' : ''}`}
                onClick={() => changeViewMode('list')}
                title="List view"
              >
                {viewMode === 'list' && (
                  <motion.div
                    layoutId="viewModePill"
                    className="seg-pill"
                    transition={{ type: 'spring', stiffness: 450, damping: 32 }}
                  />
                )}
                <List size={14} />
              </button>
            </div>

            <AnimatePresence>
              {syncing && (
                <motion.div
                  className="sync-pill"
                  initial={{ opacity: 0, scale: 0.9 }}
                  animate={{ opacity: 1, scale: 1 }}
                  exit={{ opacity: 0, scale: 0.9 }}
                  transition={{ duration: 0.18, ease: EASE_OUT_EXPO }}
                  title="Syncing metadata automatically"
                >
                  <RefreshCw size={12} className="spin" />
                  <span>Syncing</span>
                </motion.div>
              )}
            </AnimatePresence>

            {activeView === 'files' ? (
              <>
                <input
                  type="file"
                  multiple
                  ref={fileInputRef}
                  style={{ display: 'none' }}
                  onChange={handleWebFileChange}
                />
                <input
                  type="file"
                  accept="image/*"
                  multiple
                  ref={photoInputRef}
                  style={{ display: 'none' }}
                  onChange={handleWebFileChange}
                />
              </>
            ) : (
              files.length > 0 && (
                <button
                  className="btn btn-danger"
                  onClick={() => {
                    setDeleteRemoteChecked(true);
                    setIsEmptyTrashModalOpen(true);
                  }}
                >
                  <Trash2 size={15} />
                  <span>Empty Trash</span>
                </button>
              )
            )}
          </div>
        </div>

        <AnimatePresence mode="wait">
          <motion.div
            key={`${activeView}:${currentPath}:${viewMode}`}
            className={`view-stage ${
              !loadingList && filteredFiles.length > 0 && viewMode === 'list'
                ? 'is-list-view'
                : 'is-scroll-view'
            }`}
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.16, ease: EASE_OUT_EXPO }}
          >
            {loadingList && files.length === 0 ? (
              <div className="file-grid">
                {[1, 2, 3, 4].map((n) => (
                  <div key={n} className="skeleton-card" />
                ))}
              </div>
            ) : filteredFiles.length === 0 ? (
              <div className="empty-state">
                <div className="empty-state-icon">
                  {activeView === 'trash' ? <Trash2 size={26} strokeWidth={1.5} /> : <Folder size={26} strokeWidth={1.5} />}
                </div>
                <p>
                  {searchQuery
                    ? 'No matching files'
                    : activeView === 'trash'
                      ? 'Trash is empty'
                      : 'This folder is empty'}
                </p>
                <span>
                  {activeView === 'files' && !searchQuery
                    ? 'Drop files here or tap + to upload or create a folder.'
                    : ''}
                </span>
              </div>
            ) : viewMode === 'grid' ? (
              <div className="file-grid">
                {filteredFiles.map((file) => (
                  <div
                    key={file.id || file.name}
                    className="file-card"
                    onClick={() => handleFileClick(file)}
                  >
                    <FileThumbnail
                      file={file}
                      variant="card"
                      fallbackIcon={getIcon(file, false)}
                    />
                    <div className="file-info">
                      <div className="file-name" title={file.name}>{file.name}</div>
                      <div className="file-meta">
                        {file.isUploading
                          ? (file.uploadLabel || 'Uploading...')
                          : activeView === 'trash'
                            ? `Deleted ${formatDate(file.trashed_at)}`
                            : (file.node_type === 'Directory' ? 'Folder' : formatBytes(file.size))}
                      </div>
                    </div>
                    {!file.isUploading && (
                      <div className="card-actions">{renderCardActions(file)}</div>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <div className="file-list">
                <div className="file-list-header">
                  <span>Name</span>
                  <span>{activeView === 'trash' ? 'Deleted' : 'Modified'}</span>
                  <span>Size</span>
                  <span style={{ textAlign: 'right' }}>Actions</span>
                </div>
                <div className="file-list-body">
                  {filteredFiles.map((file) => (
                    <div
                      key={file.id || file.name}
                      className="file-list-row"
                      onClick={() => handleFileClick(file)}
                    >
                      <div className="list-name-cell">
                        <FileThumbnail
                          file={file}
                          variant="row"
                          fallbackIcon={getIcon(file, true)}
                        />
                        <span className="file-name" title={file.name}>{file.name}</span>
                      </div>
                      <span className="list-meta-cell">
                        {formatDate(activeView === 'trash' ? file.trashed_at : file.modified_at)}
                      </span>
                      <span className="list-meta-cell">
                        {file.isUploading
                          ? (file.uploadLabel || 'Uploading...')
                          : file.node_type === 'Directory'
                            ? '—'
                            : formatBytes(file.size)}
                      </span>
                      <div className="list-actions-cell">{renderCardActions(file)}</div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </motion.div>
        </AnimatePresence>

        <AnimatePresence>
          {isFolderModalOpen && (
            <motion.div
              className="modal-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={() => setIsFolderModalOpen(false)}
            >
              <motion.div
                className="modal-card"
                initial={{ opacity: 0, scale: 0.96, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 8 }}
                transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                onClick={(e) => e.stopPropagation()}
              >
                <h3>New Folder</h3>
                <form onSubmit={handleConfirmCreateFolder}>
                  <input
                    type="text"
                    autoFocus
                    placeholder="Untitled folder"
                    value={newFolderName}
                    onChange={(e) => setNewFolderName(e.target.value)}
                    required
                  />
                  <div className="modal-actions">
                    <button type="button" className="btn btn-secondary" onClick={() => setIsFolderModalOpen(false)}>
                      Cancel
                    </button>
                    <button type="submit" className="btn btn-primary">
                      Create
                    </button>
                  </div>
                </form>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {renameTarget && (
            <motion.div
              className="modal-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={() => setRenameTarget(null)}
            >
              <motion.div
                className="modal-card"
                initial={{ opacity: 0, scale: 0.96, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 8 }}
                transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                onClick={(e) => e.stopPropagation()}
              >
                <h3>Rename {renameTarget.node_type === 'Directory' ? 'Folder' : 'File'}</h3>
                <form onSubmit={handleConfirmRename}>
                  <input
                    type="text"
                    autoFocus
                    placeholder="New name"
                    value={renameValue}
                    onChange={(e) => setRenameValue(e.target.value)}
                    required
                  />
                  <div className="modal-actions">
                    <button type="button" className="btn btn-secondary" onClick={() => setRenameTarget(null)}>
                      Cancel
                    </button>
                    <button type="submit" className="btn btn-primary">
                      Save
                    </button>
                  </div>
                </form>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {moveTarget && (
            <motion.div
              className="modal-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={() => setMoveTarget(null)}
            >
              <motion.div
                className="modal-card"
                initial={{ opacity: 0, scale: 0.96, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 8 }}
                transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                onClick={(e) => e.stopPropagation()}
              >
                <h3>Move "{moveTarget.name}"</h3>
                <form onSubmit={handleConfirmMove}>
                  <div className="folder-picker-list">
                    {availableFolders.map((folder) => (
                      <div
                        key={folder.id}
                        className={`folder-picker-item ${selectedDestPath === folder.path ? 'selected' : ''}`}
                        onClick={() => setSelectedDestPath(folder.path)}
                      >
                        <Folder size={15} />
                        <span>{folder.path === '/' ? 'My Files (/)' : folder.path}</span>
                      </div>
                    ))}
                  </div>
                  <div className="modal-actions">
                    <button type="button" className="btn btn-secondary" onClick={() => setMoveTarget(null)}>
                      Cancel
                    </button>
                    <button type="submit" className="btn btn-primary">
                      Move Here
                    </button>
                  </div>
                </form>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {permDeleteTarget && (
            <motion.div
              className="modal-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={() => !busyAction && setPermDeleteTarget(null)}
            >
              <motion.div
                className="modal-card"
                initial={{ opacity: 0, scale: 0.96, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 8 }}
                transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                onClick={(e) => e.stopPropagation()}
              >
                <h3>Delete Forever</h3>
                <p style={{ color: 'var(--text-secondary)', margin: '8px 0 16px 0', fontSize: '0.88rem', lineHeight: 1.45 }}>
                  Permanently delete <strong>{permDeleteTarget.name}</strong>? This cannot be undone.
                </p>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={deleteRemoteChecked}
                    onChange={(e) => setDeleteRemoteChecked(e.target.checked)}
                  />
                  <span>Also delete from Telegram Saved Messages</span>
                </label>
                <div className="modal-actions">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={busyAction}
                    onClick={() => setPermDeleteTarget(null)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger"
                    disabled={busyAction}
                    onClick={handleConfirmPermanentDelete}
                  >
                    {busyAction ? 'Deleting...' : 'Delete Forever'}
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {isEmptyTrashModalOpen && (
            <motion.div
              className="modal-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={() => !busyAction && setIsEmptyTrashModalOpen(false)}
            >
              <motion.div
                className="modal-card"
                initial={{ opacity: 0, scale: 0.96, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 8 }}
                transition={{ duration: 0.22, ease: EASE_OUT_EXPO }}
                onClick={(e) => e.stopPropagation()}
              >
                <h3>Empty Trash</h3>
                <p style={{ color: 'var(--text-secondary)', margin: '8px 0 16px 0', fontSize: '0.88rem', lineHeight: 1.45 }}>
                  Permanently delete all items in Trash? This cannot be undone.
                </p>
                <label className="checkbox-row">
                  <input
                    type="checkbox"
                    checked={deleteRemoteChecked}
                    onChange={(e) => setDeleteRemoteChecked(e.target.checked)}
                  />
                  <span>Also delete files from Telegram Saved Messages</span>
                </label>
                <div className="modal-actions">
                  <button
                    type="button"
                    className="btn btn-secondary"
                    disabled={busyAction}
                    onClick={() => setIsEmptyTrashModalOpen(false)}
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    className="btn btn-danger"
                    disabled={busyAction}
                    onClick={handleConfirmEmptyTrash}
                  >
                    {busyAction ? 'Emptying...' : 'Empty Trash'}
                  </button>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {previewFile && (
            <motion.div
              className="modal-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.18 }}
              onClick={() => setPreviewFile(null)}
            >
              <motion.div
                className="preview-modal-card"
                initial={{ opacity: 0, scale: 0.96, y: 10 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.96, y: 10 }}
                transition={{ duration: 0.24, ease: EASE_OUT_EXPO }}
                onClick={(e) => e.stopPropagation()}
              >
                <div className="preview-header">
                  <span className="preview-title" title={previewFile.name}>{previewFile.name}</span>
                  <button
                    type="button"
                    className="icon-btn"
                    onClick={() => setPreviewFile(null)}
                    title="Close (Esc)"
                  >
                    <X size={16} />
                  </button>
                </div>

                <div className="preview-body">
                  {previewState.loading && (
                    <p style={{ color: 'var(--text-secondary)', fontSize: '0.9rem' }}>Loading preview...</p>
                  )}
                  {!previewState.loading && previewState.error && (
                    <p style={{ color: 'var(--danger)', fontSize: '0.9rem' }}>{previewState.error}</p>
                  )}
                  {!previewState.loading && !previewState.error && previewState.data && (
                    <>
                      {previewState.data.kind === 'image' && (
                        <img src={previewState.data.url} alt={previewFile.name} className="preview-image" />
                      )}
                      {previewState.data.kind === 'video' && (
                        <video src={previewState.data.url} controls playsInline className="preview-video" />
                      )}
                      {previewState.data.kind === 'audio' && (
                        <audio src={previewState.data.url} controls className="preview-audio" />
                      )}
                      {previewState.data.kind === 'pdf' && (
                        <PdfPreview
                          url={previewState.data.url}
                          fileName={previewFile.name}
                          onDownload={handleDownloadPreview}
                        />
                      )}
                      {previewState.data.kind === 'text' && (
                        <pre className="preview-text">{previewState.data.text}</pre>
                      )}
                      {previewState.data.kind === 'other' && (
                        <div style={{ textAlign: 'center', color: 'var(--text-secondary)' }}>
                          <File size={48} strokeWidth={1.3} style={{ marginBottom: '12px', color: 'var(--text-muted)' }} />
                          <p style={{ margin: '0 0 6px 0', color: 'var(--text-primary)', fontWeight: 500 }}>{previewFile.name}</p>
                          <p style={{ margin: 0, fontSize: '0.84rem', color: 'var(--text-muted)' }}>
                            {formatBytes(previewFile.size)} • No inline preview available
                          </p>
                        </div>
                      )}
                    </>
                  )}
                </div>

                <div className="preview-footer">
                  <span style={{ fontSize: '0.82rem', color: 'var(--text-muted)' }}>
                    {formatBytes(previewFile.size)}
                  </span>
                  <div style={{ display: 'flex', gap: '8px' }}>
                    {isTauri() && (
                      <button type="button" className="btn btn-secondary" onClick={handleOpenExternal}>
                        <ExternalLink size={15} /> Open in App
                      </button>
                    )}
                    <button
                      type="button"
                      className="btn btn-primary"
                      disabled={downloadingPreview}
                      onClick={handleDownloadPreview}
                    >
                      <Download size={15} /> {downloadingPreview ? 'Saving...' : 'Download / Save'}
                    </button>
                  </div>
                </div>
              </motion.div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {uploading && (
            <motion.div
              className="upload-status-pill"
              initial={{ opacity: 0, y: 12, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.95 }}
              transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
            >
              <RefreshCw size={14} className="spin" />
              <span>{uploadStatusText || 'Uploading...'}</span>
            </motion.div>
          )}
        </AnimatePresence>

        {activeView === 'files' && (
          <>
            <AnimatePresence>
              {isFabOpen && (
                <motion.div
                  className="fab-backdrop"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.16 }}
                  onClick={() => setIsFabOpen(false)}
                />
              )}
            </AnimatePresence>

            <div className="fab-container">
              <AnimatePresence>
                {isFabOpen && (
                  <motion.div
                    className="fab-menu"
                    initial={{ opacity: 0, scale: 0.9, y: 12 }}
                    animate={{ opacity: 1, scale: 1, y: 0 }}
                    exit={{ opacity: 0, scale: 0.92, y: 10 }}
                    transition={{ type: 'spring', stiffness: 460, damping: 30 }}
                  >
                    <button
                      type="button"
                      className="fab-menu-item"
                      disabled={uploading}
                      onClick={handleUploadFileClick}
                    >
                      <span className="fab-menu-icon">
                        <FileUp size={16} />
                      </span>
                      <span>Upload File</span>
                    </button>
                    <button
                      type="button"
                      className="fab-menu-item"
                      disabled={uploading}
                      onClick={handleUploadPhotoClick}
                    >
                      <span className="fab-menu-icon is-photo">
                        <ImageIcon size={16} />
                      </span>
                      <span>Upload Photo</span>
                    </button>
                    <button
                      type="button"
                      className="fab-menu-item"
                      onClick={handleNewFolderClick}
                    >
                      <span className="fab-menu-icon is-folder">
                        <FolderPlus size={16} />
                      </span>
                      <span>New Folder</span>
                    </button>
                  </motion.div>
                )}
              </AnimatePresence>

              <button
                type="button"
                className="fab-main"
                aria-label={isFabOpen ? 'Close actions' : 'Add file, photo, or folder'}
                aria-expanded={isFabOpen}
                onClick={() => setIsFabOpen((prev) => !prev)}
              >
                <motion.span
                  style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
                  animate={{ rotate: isFabOpen ? 45 : 0 }}
                  transition={{ type: 'spring', stiffness: 460, damping: 28 }}
                >
                  <Plus size={24} strokeWidth={2.2} />
                </motion.span>
              </button>
            </div>
          </>
        )}

        <div className="toast-container">
          <AnimatePresence>
            {toasts.map((t) => (
              <motion.div
                key={t.id}
                layout
                initial={{ opacity: 0, y: 12, scale: 0.96 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 8, scale: 0.96 }}
                transition={{ duration: 0.2, ease: EASE_OUT_EXPO }}
                className={`toast ${t.type}`}
              >
                <span>{t.message}</span>
                <button
                  type="button"
                  onClick={() => setToasts((prev) => prev.filter((item) => item.id !== t.id))}
                  style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', padding: 0, display: 'flex' }}
                >
                  <X size={13} />
                </button>
              </motion.div>
            ))}
          </AnimatePresence>
      </div>
    </div>
  );
}
