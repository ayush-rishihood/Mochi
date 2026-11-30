import { useState, useEffect, useCallback, useRef } from 'react';

export function useStudyPiP({ theme = 'sakura' } = {}) {
  const isDocumentPipSupported =
    typeof window !== 'undefined' &&
    'documentPictureInPicture' in window &&
    typeof window.documentPictureInPicture?.requestWindow === 'function';

  const [pipMode, setPipMode] = useState('closed'); // 'closed' | 'document' | 'floating'
  const [isCompact, setIsCompact] = useState(false);
  const [pipContainer, setPipContainer] = useState(null);
  const [pipNotice, setPipNotice] = useState('');
  const pipWindowRef = useRef(null);

  const closePiP = useCallback(() => {
    if (pipWindowRef.current) {
      try {
        pipWindowRef.current.close();
      } catch {}
      pipWindowRef.current = null;
    }
    setPipContainer(null);
    setPipMode('closed');
  }, []);

  // Keep Document PiP theme synchronized with main app theme
  useEffect(() => {
    if (pipWindowRef.current && !pipWindowRef.current.closed) {
      pipWindowRef.current.document.documentElement.dataset.theme = theme;
    }
  }, [theme]);

  // Clean up on unmount
  useEffect(() => {
    return () => {
      if (pipWindowRef.current) {
        try {
          pipWindowRef.current.close();
        } catch {}
      }
    };
  }, []);

  const openPiP = useCallback(async () => {
    setPipNotice('');

    // If already open in document mode, focus it
    if (pipWindowRef.current && !pipWindowRef.current.closed) {
      pipWindowRef.current.focus();
      return;
    }

    if (!isDocumentPipSupported) {
      setPipMode('floating');
      setPipNotice('Native Document PiP is unavailable in this browser — using in-app floating mode.');
      return;
    }

    try {
      const width = isCompact ? 330 : 390;
      const height = isCompact ? 225 : 460;
      const pipWin = await window.documentPictureInPicture.requestWindow({
        width,
        height,
      });

      // Copy stylesheets & Google Fonts so Tailwind and theme CSS variables work identically
      const styleNodes = document.querySelectorAll('style, link[rel="stylesheet"]');
      styleNodes.forEach((node) => {
        pipWin.document.head.appendChild(node.cloneNode(true));
      });

      pipWin.document.title = 'Mochi • Study PiP';
      pipWin.document.documentElement.dataset.theme = theme;
      pipWin.document.body.className =
        'min-h-screen antialiased overflow-x-hidden bg-[var(--bg-base)] text-[var(--text-primary)]';

      const mount = pipWin.document.createElement('div');
      mount.id = 'mochi-pip-root';
      pipWin.document.body.appendChild(mount);

      pipWin.addEventListener('pagehide', () => {
        pipWindowRef.current = null;
        setPipContainer(null);
        setPipMode('closed');
      });

      pipWindowRef.current = pipWin;
      setPipContainer(mount);
      setPipMode('document');
    } catch (err) {
      // Graceful fallback if user blocks or browser rejects PiP
      setPipMode('floating');
      setPipNotice(
        err?.name === 'NotAllowedError'
          ? 'Browser blocked pop-out PiP — switched to in-app floating mode.'
          : 'Could not open OS PiP window — using in-app floating mode.'
      );
    }
  }, [isDocumentPipSupported, isCompact, theme]);

  const toggleCompact = useCallback(() => {
    setIsCompact((prev) => {
      const next = !prev;
      if (pipWindowRef.current && !pipWindowRef.current.closed) {
        try {
          pipWindowRef.current.resizeTo(next ? 330 : 390, next ? 225 : 460);
        } catch {}
      }
      return next;
    });
  }, []);

  const expandToMainApp = useCallback(
    (onNavigateStudy) => {
      try {
        window.focus();
      } catch {}
      onNavigateStudy?.();
    },
    []
  );

  return {
    isDocumentPipSupported,
    pipMode,
    isCompact,
    pipContainer,
    pipNotice,
    openPiP,
    closePiP,
    toggleCompact,
    expandToMainApp,
  };
}
