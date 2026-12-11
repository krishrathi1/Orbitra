/*
  Stand-in for the Electron preload bridge (`out/preload/uiPreload.js`).
  The decoded repo does not include the Electron main process, so this file
  answers the renderer's IPC calls in the browser to keep the UI usable.
*/
(function () {
  if (window.electronAPI) return;

  var noop = function () {};
  var unsub = function () { return noop; };
  var SETTINGS_KEY = 'orbitra:web:settings';

  function loadSettings() {
    try {
      var raw = window.localStorage.getItem(SETTINGS_KEY);
      if (raw) return JSON.parse(raw) || {};
    } catch (e) {}
    return {};
  }

  var settings = loadSettings();
  if (settings.hasCompletedOnboarding === undefined) {
    settings.hasCompletedOnboarding = false;
  }

  function saveSettings() {
    try {
      window.localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
    } catch (e) {}
  }

  function markOnboardingComplete() {
    if (settings.hasCompletedOnboarding === true) return;
    settings.hasCompletedOnboarding = true;
    settings.onboardingCompletedAt = Date.now();
    saveSettings();
    if (window.location.pathname.indexOf('/onboarding') === 0) {
      window.location.replace('/newtab');
    }
  }

  // First screen: a new visitor starts the setup. A returning visitor goes
  // straight to the app, so onboarding shows only the first time.
  (function firstScreen() {
    var path = window.location.pathname;
    if (path === '/' || path === '/index.html') {
      window.location.replace(
        settings.hasCompletedOnboarding === true ? '/newtab' : '/onboarding'
      );
    }
  })();

  var companion = { seed: null, appearance: null, name: null };

  var user = {
    id: 'local-user',
    email: 'local@example.com',
    name: 'Local User',
    emailVerified: true
  };
  var access = {
    hasAccess: true,
    hasBeenInvited: true,
    inviteRedeemWindowOpen: false,
    onWaitlist: false,
    offboarded: false,
    legalGate: null
  };

  window.electronAPI = {
    getWindowId: function () { return 'web-window'; },
    getLayerId: function () { return 'web-ui'; },
    getProfileId: function () { return 'local-profile'; },
    getInitialTheme: function () { return 'light'; },
    getInitialProfileTheme: function () { return { hue: 266, chroma: 0.025 }; },

    sendUIEvent: noop,
    sendIPCCommand: function (command) {
      if (command && command.domain === 'onboarding') {
        var done =
          command.action === 'complete' ||
          command.action === 'exitSetup' ||
          command.action === 'skipRemaining';
        if (done) markOnboardingComplete();
      }
    },
    onEvent: unsub,
    onIPCSignal: unsub,
    onIPCState: unsub,
    subscribeIPCSignal: noop,
    unsubscribeIPCSignal: noop,
    subscribeMainEvent: noop,
    unsubscribeMainEvent: noop,
    subscribeIPCState: noop,
    unsubscribeIPCState: noop,

    invoke: function (name, payload) {
      if (name === 'auth:get') {
        return Promise.resolve({
          user: user,
          access: access,
          error: null,
          legalGateBinding: null,
          pendingSignupEmail: null,
          pendingVerificationAttemptId: null
        });
      }
      if (name === 'auth:is-admin') return Promise.resolve({ isAdmin: false });
      if (name === 'auth:get-access') return Promise.resolve(access);
      if (name === 'onboarding:ensure-onboarding-companion') {
        return Promise.resolve({
          id: 'local-companion',
          visualsSeed: companion.seed || 'local-demo-seed',
          appearance: companion.appearance,
          name: companion.name
        });
      }
      if (name === 'settings:get') {
        var key = payload && payload.key;
        return Promise.resolve({ value: settings[key] !== undefined ? settings[key] : null });
      }
      if (name === 'settings:set') {
        if (payload && payload.key) {
          settings[payload.key] = payload.value;
          saveSettings();
        }
        return Promise.resolve({ success: true });
      }
      if (name === 'dialog:pick-directory') return Promise.resolve({ canceled: true });
      if (name === 'app:get-file-icon') return Promise.resolve(null);
      if (name === 'fs:list-files') return Promise.resolve({ files: [] });
      return Promise.resolve({ success: true, value: null });
    },

    invokeIPCQuery: function (q) {
      if (q && q.domain === 'onboarding' && q.action === 'resumeSetup') {
        return Promise.resolve({ success: true, formData: null });
      }
      if (q && q.domain === 'onboarding' && q.action === 'getCompanionPreview') {
        return Promise.resolve({
          success: true,
          companion: null,
          draft: {
            visualsSeed: companion.seed || 'local-demo-seed',
            appearance: companion.appearance,
            name: companion.name
          }
        });
      }
      if (q && q.domain === 'onboarding' && q.action === 'saveCompanionPreview') {
        var p = q.payload || {};
        companion.seed = p.visualsSeed || companion.seed;
        companion.appearance = p.appearance !== undefined ? p.appearance : companion.appearance;
        companion.name = p.name !== undefined ? p.name : companion.name;
        return Promise.resolve({ success: true });
      }
      return Promise.resolve({ success: true, value: null });
    }
  };

  window.__dialogBridge = {
    showConfirm: function (message) { return window.confirm(message); },
    showAlert: function (message) { window.alert(message); },
    showPrompt: function (message, def) { return window.prompt(message, def); }
  };
})();
