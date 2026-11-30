import { useState, useEffect, useCallback } from 'react';
import { useRegisterSW } from 'virtual:pwa-register/react';

export function usePwaStatus() {
  const [installPrompt, setInstallPrompt] = useState(null);

  const {
    needRefresh: [needRefresh, setNeedRefresh],
    updateServiceWorker,
  } = useRegisterSW({
    onRegisteredSW() {},
    onRegisterError() {},
  });

  useEffect(() => {
    const handler = (e) => {
      e.preventDefault();
      setInstallPrompt(e);
    };
    window.addEventListener('beforeinstallprompt', handler);
    return () => window.removeEventListener('beforeinstallprompt', handler);
  }, []);

  const promptInstall = useCallback(async () => {
    if (!installPrompt) return false;
    installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    setInstallPrompt(null);
    return choice?.outcome === 'accepted';
  }, [installPrompt]);

  const dismissUpdate = useCallback(() => setNeedRefresh(false), [setNeedRefresh]);

  return {
    canInstall: !!installPrompt,
    promptInstall,
    needRefresh,
    applyUpdate: () => updateServiceWorker(true),
    dismissUpdate,
  };
}
