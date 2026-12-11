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

  // Some setup steps get their content from the desktop app, so they have no
  // Continue button here. This small Next button moves to the next step.
  var ONBOARDING_STEPS = [
    'welcome',
    'authentication',
    'team',
    'tabs',
    'browser-import',
    'companion-name',
    'workplace',
    'use-cases',
    'ai-history-import',
    'integrations',
    'launch'
  ];

  function goToNextStep() {
    var path = window.location.pathname;
    var current = path.indexOf('/onboarding/') === 0 ? path.slice('/onboarding/'.length) : '';
    var at = ONBOARDING_STEPS.indexOf(current);
    var next = at >= 0 ? ONBOARDING_STEPS[at + 1] : 'workplace';
    if (!next) {
      markOnboardingComplete();
      return;
    }
    settings.activeStep = next;
    saveSettings();
    window.location.href = '/onboarding/' + next;
  }

  function addNextButton() {
    if (window.location.pathname.indexOf('/onboarding') !== 0) return;
    if (document.getElementById('web-next-step')) return;
    var button = document.createElement('button');
    button.id = 'web-next-step';
    button.type = 'button';
    button.textContent = 'Next';
    button.style.cssText =
      'position:fixed;left:50%;bottom:24px;transform:translateX(-50%);' +
      'z-index:2147483647;height:44px;' +
      'padding:0 24px;border-radius:9999px;border:1px solid rgba(0,0,0,0.12);' +
      'background:#111;color:#fff;font:500 15px/1 system-ui,sans-serif;' +
      'box-shadow:0 6px 20px rgba(0,0,0,0.18);cursor:pointer';
    button.addEventListener('click', goToNextStep);
    document.body.appendChild(button);
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', addNextButton);
  } else {
    addNextButton();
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

  var COMPANION_KEY = 'orbitra:web:companion';
  var DEFAULT_SEED = 'local-demo-seed';

  function loadCompanion() {
    try {
      var raw = window.localStorage.getItem(COMPANION_KEY);
      if (raw) return JSON.parse(raw) || {};
    } catch (e) {}
    return {};
  }

  var companion = loadCompanion();
  if (!companion.seed) companion.seed = DEFAULT_SEED;
  if (companion.appearance === undefined) companion.appearance = null;
  if (companion.name === undefined) companion.name = null;

  function saveCompanion() {
    try {
      window.localStorage.setItem(COMPANION_KEY, JSON.stringify(companion));
    } catch (e) {}
  }

  // The renderer reads a full companion record back after every save. If a
  // save returns no visualsSeed or appearance, the 3D character goes blank.
  function companionRecord() {
    return {
      id: 'local-companion',
      visualsSeed: companion.seed,
      appearance: companion.appearance,
      name: companion.name,
      personality: companion.personality || 'normal'
    };
  }

  var access = {
    hasAccess: true,
    hasBeenInvited: true,
    inviteRedeemWindowOpen: false,
    onWaitlist: false,
    offboarded: false,
    legalGate: null
  };

  // ---- Local sign-in ----------------------------------------------------
  // The real app delegates auth to the Electron main process. Here the account
  // lives in the browser so the sign-in screens can be used and checked.
  var AUTH_KEY = 'orbitra:web:auth';
  var listeners = {};

  function emit(channel, payload) {
    var list = listeners[channel];
    if (!list) return;
    list.slice().forEach(function (fn) {
      try {
        fn(payload);
      } catch (e) {
        console.error('[mock] listener failed for ' + channel, e);
      }
    });
  }

  var stateListeners = {};

  function emitState(topic, key, state) {
    var subscriptionKey = topic + ':' + key;
    var list = stateListeners[subscriptionKey];
    if (!list) return;
    list.slice().forEach(function (fn) {
      try {
        fn({ topic: topic, key: key, subscriptionKey: subscriptionKey, state: state });
      } catch (e) {
        console.error('[mock] state listener failed for ' + subscriptionKey, e);
      }
    });
  }

  function loadAuth() {
    try {
      var raw = window.localStorage.getItem(AUTH_KEY);
      if (raw) return JSON.parse(raw) || {};
    } catch (e) {}
    return {};
  }

  var auth = loadAuth();

  function saveAuth() {
    try {
      window.localStorage.setItem(AUTH_KEY, JSON.stringify(auth));
    } catch (e) {}
  }

  function makeUser(email) {
    return {
      id: 'local-user',
      email: email || 'local@example.com',
      name: (email || 'local').split('@')[0],
      emailVerified: true
    };
  }

  function currentUser() {
    return auth.user || null;
  }

  function setSignedIn(email, loginMethod) {
    auth.user = makeUser(email);
    auth.pendingEmail = null;
    auth.pendingAttempt = null;
    saveAuth();
    emit('auth:update', {
      isAuthenticated: true,
      user: auth.user,
      access: access,
      loginMethod: loginMethod || 'password',
      legalGateBinding: null
    });
    return { success: true };
  }

  function setSignedOut() {
    auth.user = null;
    saveAuth();
    emit('auth:update', { isAuthenticated: false, user: null, access: null });
    return { success: true };
  }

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
    onEvent: function (channel, cb) {
      if (typeof cb !== 'function') return noop;
      (listeners[channel] || (listeners[channel] = [])).push(cb);
      return function () {
        var list = listeners[channel];
        if (!list) return;
        var at = list.indexOf(cb);
        if (at >= 0) list.splice(at, 1);
      };
    },
    onIPCSignal: function (target, cb) {
      if (typeof cb !== 'function' || !target) return noop;
      var key = target.domain + ':' + target.type;
      (listeners['signal:' + key] || (listeners['signal:' + key] = [])).push(cb);
      return function () {};
    },
    onIPCState: function (subscriptionKey, cb) {
      if (typeof cb !== 'function' || !subscriptionKey) return noop;
      (stateListeners[subscriptionKey] || (stateListeners[subscriptionKey] = [])).push(cb);
      return function () {};
    },
    onIPCState: unsub,
    subscribeIPCSignal: noop,
    unsubscribeIPCSignal: noop,
    subscribeMainEvent: noop,
    unsubscribeMainEvent: noop,
    subscribeIPCState: noop,
    unsubscribeIPCState: noop,

    invoke: function (name, payload) {
      if (name === 'auth:get') {
        var signedIn = currentUser();
        return Promise.resolve({
          user: signedIn,
          access: signedIn ? access : null,
          error: null,
          legalGateBinding: null,
          pendingSignupEmail: signedIn ? null : auth.pendingEmail || null,
          pendingVerificationAttemptId: signedIn ? null : auth.pendingAttempt || null
        });
      }
      if (name === 'auth:is-admin') return Promise.resolve({ isAdmin: false });
      if (name === 'auth:get-access') return Promise.resolve(access);
      if (name === 'auth:password-login') {
        return Promise.resolve(setSignedIn(payload && payload.email, 'password'));
      }
      if (name === 'auth:sign-up' || name === 'auth:magic-link') {
        auth.pendingEmail = (payload && payload.email) || null;
        auth.pendingAttempt = 'local-attempt';
        saveAuth();
        emit('auth:waiting-for-verification', {
          email: auth.pendingEmail,
          attemptId: auth.pendingAttempt
        });
        return Promise.resolve({
          success: true,
          pendingVerificationAttemptId: auth.pendingAttempt
        });
      }
      if (name === 'auth:resend-verification-email') {
        auth.pendingAttempt = 'local-attempt';
        saveAuth();
        return Promise.resolve({
          success: true,
          pendingVerificationAttemptId: auth.pendingAttempt
        });
      }
      if (name === 'auth:verify-otp') {
        return Promise.resolve(setSignedIn(payload && payload.email, 'otp'));
      }
      if (name === 'auth:oauth-login' || name === 'auth:oauth-login-in-default-browser') {
        return Promise.resolve(setSignedIn(null, 'oauth'));
      }
      if (name === 'auth:sign-out') return Promise.resolve(setSignedOut());
      if (name === 'app:open-external-url') {
        // No real browser handoff on the web: finish the local sign-in instead.
        setTimeout(function () { setSignedIn(null, 'browser'); }, 800);
        return Promise.resolve({ success: true });
      }
      if (name === 'onboarding:ensure-onboarding-companion') {
        var ensured = companionRecord();
        saveCompanion();
        return Promise.resolve(ensured);
      }
      if (name === 'onboarding:update-companion-customization') {
        var patch = payload || {};
        if (patch.visualsSeed) companion.seed = patch.visualsSeed;
        if (patch.appearance !== undefined) companion.appearance = patch.appearance;
        if (patch.name !== undefined) companion.name = patch.name;
        if (patch.companionPersonality) companion.personality = patch.companionPersonality;
        saveCompanion();
        return Promise.resolve(companionRecord());
      }
      if (name === 'onboarding:generate-companion-name') {
        return Promise.resolve({ name: 'Ori' });
      }
      if (name === 'onboarding:get-pending-hire') {
        return Promise.resolve({ companion: null });
      }
      if (name === 'onboarding:clear-pending-hire') {
        return Promise.resolve({ success: true });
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
      if (name === 'integration:get-connections') {
        return Promise.resolve({ integrations: [] });
      }
      if (name === 'dialog:pick-directory') return Promise.resolve({ canceled: true });
      if (name === 'app:get-file-icon') return Promise.resolve(null);
      if (name === 'fs:list-files') return Promise.resolve({ files: [] });
      return Promise.resolve({ success: true, value: null });
    },

    invokeIPCQuery: function (q) {
      if (q && q.domain === 'auth') {
        // The desktop sign-in handoff has no main process here. Report a
        // finished handoff, and sign the visitor in shortly after the click.
        if (
          q.action === 'startDesktopOnboardingAuth' ||
          q.action === 'retryDesktopOnboardingAuth' ||
          q.action === 'switchDesktopOnboardingAccount' ||
          q.action === 'openDesktopOnboardingAuth'
        ) {
          setTimeout(function () { setSignedIn(null, 'browser'); }, 800);
          return Promise.resolve({ status: 'opening' });
        }
        if (q.action === 'getDesktopOnboardingAuthStatus') {
          return Promise.resolve({
            status: currentUser() ? 'complete' : 'idle'
          });
        }
        if (q.action === 'loadSignupLegalBundle') {
          return Promise.resolve({ documents: [], revision: 1 });
        }
      }
      if (q && q.domain === 'onboarding' && q.action === 'resumeSetup') {
        return Promise.resolve({
          success: true,
          formData: null,
          activeStep: settings.activeStep || 'welcome'
        });
      }
      if (q && q.domain === 'onboarding' && q.action === 'saveStep') {
        var stepPayload = q.payload || {};
        settings.activeStep = stepPayload.nextStep || stepPayload.step || settings.activeStep;
        saveSettings();
        return Promise.resolve({ success: true });
      }
      if (q && q.domain === 'onboarding' && q.action === 'getCompanionPreview') {
        return Promise.resolve({
          success: true,
          companion: null,
          draft: {
            visualsSeed: companion.seed,
            appearance: companion.appearance,
            name: companion.name
          }
        });
      }
      if (q && q.domain === 'onboarding' && q.action === 'saveCompanionPreview') {
        var p = q.payload || {};
        if (p.visualsSeed) companion.seed = p.visualsSeed;
        if (p.appearance !== undefined) companion.appearance = p.appearance;
        if (p.name !== undefined) companion.name = p.name;
        saveCompanion();
        return Promise.resolve({ success: true });
      }
      return Promise.resolve({ success: true, value: null });
    }
  };

  // The sign-in step asks the desktop app to open a browser tab. There is no
  // main process here, so the same button finishes a local sign-in instead.
  document.addEventListener(
    'click',
    function (event) {
      var el = event.target && event.target.closest ? event.target.closest('button') : null;
      if (!el) return;
      var label = (el.innerText || '').trim();
      if (/(Open|Try again) in your browser/i.test(label)) {
        setTimeout(function () {
          setSignedIn(null, 'browser');
        }, 600);
      }
    },
    true
  );

  window.__dialogBridge = {
    showConfirm: function (message) { return window.confirm(message); },
    showAlert: function (message) { window.alert(message); },
    showPrompt: function (message, def) { return window.prompt(message, def); }
  };
})();
