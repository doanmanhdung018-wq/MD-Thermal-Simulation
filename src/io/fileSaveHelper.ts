type PermissionMode = 'read' | 'readwrite';

interface DirHandleLike {
  name: string;
  queryPermission?: (opts: { mode: PermissionMode }) => Promise<PermissionState>;
  requestPermission?: (opts: { mode: PermissionMode }) => Promise<PermissionState>;
  getFileHandle: (
    name: string,
    opts: { create: boolean },
  ) => Promise<{
    createWritable: () => Promise<{
      write: (data: Blob) => Promise<void>;
      close: () => Promise<void>;
    }>;
  }>;
}

/**
 * Saves text content to either the user-chosen FileSystemDirectoryHandle
 * (Chrome/Edge File System Access API) or falls back to standard browser download.
 */
export async function saveTextFile(
  filename: string,
  content: string,
  mimeType: string,
  dirHandle?: unknown | null,
): Promise<boolean> {
  const handleObj = dirHandle as DirHandleLike | null | undefined;
  if (handleObj && typeof handleObj.getFileHandle === 'function') {
    try {
      if (typeof handleObj.queryPermission === 'function') {
        let perm = await handleObj.queryPermission({ mode: 'readwrite' });
        if (perm !== 'granted' && typeof handleObj.requestPermission === 'function') {
          perm = await handleObj.requestPermission({ mode: 'readwrite' });
        }
        if (perm !== 'granted') {
          throw new Error('Write permission not granted for target folder.');
        }
      }

      const fileHandle = await handleObj.getFileHandle(filename, { create: true });
      const writable = await fileHandle.createWritable();
      await writable.write(new Blob([content], { type: mimeType }));
      await writable.close();
      return true;
    } catch (err) {
      console.warn('Failed saving to chosen directory handle:', err);
    }
  }

  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  return false;
}

export async function pickDirectoryHandle(): Promise<{
  name: string;
  handle: unknown;
} | null> {
  const picker = (
    window as unknown as {
      showDirectoryPicker?: (opts?: { mode?: PermissionMode }) => Promise<DirHandleLike>;
    }
  ).showDirectoryPicker;
  if (!picker) return null;
  try {
    const handle = await picker({ mode: 'readwrite' });
    if (typeof handle.queryPermission === 'function') {
      const perm = await handle.queryPermission({ mode: 'readwrite' });
      if (perm !== 'granted' && typeof handle.requestPermission === 'function') {
        await handle.requestPermission({ mode: 'readwrite' });
      }
    }
    return { name: handle.name, handle };
  } catch {
    return null;
  }
}
