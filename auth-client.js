/* AL SAFA customer authentication. Load the vendored Supabase SDK before this file. */
(() => {
  'use strict';
  if (window.SafaAuth) return;

  const SUPABASE_URL = 'https://kihfrehwkbnlbizuftnz.supabase.co';
  const PUBLISHABLE_KEY = 'sb_publishable_s-U_XMfhmd7NlD3GywEzXw_BN0QCWEw';
  const STORAGE_KEY = 'safa-customer-auth-v1';
  const NEXT_KEY = 'safa-auth-next-v1';
  const PROFILE_FIELDS = 'user_id,full_name,email,phone,contact_phone,company,city,website,auth_providers,created_at,updated_at,last_sign_in_at';
  const EDITABLE_FIELDS = Object.freeze({full_name:100,contact_phone:40,company:120,city:100,website:2048});
  const state = {
    loading:true, user:null, profile:null, role:null, recovery:false, error:null,
    providers:{known:false,email:null,facebook:false,phone:false,whatsapp:false,signupEnabled:null,confirmationRequired:null,manualLinking:null}
  };
  let client = null;
  let session = null;
  let profileTask = null;
  let profileTaskUser = null;
  let providerTask = null;
  let epoch = 0;

  function authError(code, message, cause) {
    const error = new Error(message);
    error.code = code;
    if (cause?.status) error.status = cause.status;
    if (cause) error.cause = cause;
    return error;
  }
  function safeError(error) {
    return error ? {code:error.code || 'auth_error',message:error.message || 'Authentication could not be completed.',status:error.status || null} : null;
  }
  function snapshot() {
    return {loading:state.loading,user:state.user,profile:state.profile,role:state.role,recovery:state.recovery,error:state.error,providers:{...state.providers}};
  }
  function announce(event) {
    // Session tokens, passwords and OTPs never enter application events.
    document.dispatchEvent(new CustomEvent('safa:auth',{detail:{event,...snapshot()}}));
  }
  function sanitizeNext(value) {
    if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//') || /[\\\u0000-\u001f\u007f]/.test(value)) return '/account/';
    try {
      const url = new URL(value,window.location.origin);
      if (url.origin !== window.location.origin || !/^https?:$/.test(url.protocol)) return '/account/';
      return url.pathname + url.search + url.hash;
    } catch { return '/account/'; }
  }
  function rememberNext(value) {
    if (value == null) return;
    try { sessionStorage.setItem(NEXT_KEY,JSON.stringify({path:sanitizeNext(value),at:Date.now()})); } catch { /* Storage may be blocked. */ }
  }
  function consumeNext() {
    try {
      const raw = sessionStorage.getItem(NEXT_KEY);
      sessionStorage.removeItem(NEXT_KEY);
      const saved = JSON.parse(raw || 'null');
      if (saved && Date.now() - saved.at >= 0 && Date.now() - saved.at < 30 * 60 * 1000) return sanitizeNext(saved.path);
    } catch { /* A missing or invalid record falls back to the account page. */ }
    return '/account/';
  }
  function returnUrl() { return new URL('/account/',window.location.origin).href; }
  function normalizeEmail(value) {
    const email = String(value || '').trim();
    if (!email || email.length > 320 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw authError('invalid_email','Enter a valid email address.');
    return email;
  }
  function normalizePassword(value) {
    if (typeof value !== 'string' || value.length < 8 || value.length > 128) throw authError('weak_password','Use a password between 8 and 128 characters.');
    return value;
  }
  function digits(value) {
    return String(value || '').replace(/[٠-٩]/g,c=>String(c.charCodeAt(0)-1632)).replace(/[۰-۹]/g,c=>String(c.charCodeAt(0)-1776));
  }
  function normalizePhone(value) {
    const phone = digits(value).trim().replace(/[\s()-]/g,'').replace(/^00/,'+');
    if (!/^\+[1-9]\d{6,14}$/.test(phone)) throw authError('invalid_phone','Enter your phone number with its international country code.');
    return phone;
  }
  function useSession(value) {
    const nextUser = value?.user || null;
    if (state.user?.id !== nextUser?.id) {
      epoch++;
      state.profile = null;
      state.role = null;
      state.recovery = false;
      profileTask = null;
      profileTaskUser = null;
    }
    session = value || null;
    state.user = nextUser;
  }
  function throwIfError(result) {
    if (result?.error) throw result.error;
    return result?.data;
  }
  async function requireClient() {
    await api.ready;
    if (!client) throw authError('sdk_unavailable','Authentication could not load. Refresh the page and try again.');
    return client;
  }
  async function requireSession() {
    await requireClient();
    const data = throwIfError(await client.auth.getSession());
    useSession(data?.session);
    if (!session || !state.user) throw authError('not_authenticated','Sign in to continue.');
    return session;
  }
  async function refreshProviders() {
    if (providerTask) return providerTask;
    providerTask = (async()=>{
      const controller = new AbortController();
      const timeout = setTimeout(()=>controller.abort(),8000);
      try {
        const response = await fetch(SUPABASE_URL+'/auth/v1/settings',{headers:{apikey:PUBLISHABLE_KEY},cache:'no-store',signal:controller.signal});
        if (!response.ok) throw authError('provider_settings_unavailable','Sign-in options could not be checked.');
        const settings = await response.json();
        if (!settings || typeof settings.external !== 'object') throw authError('provider_settings_unavailable','Sign-in options could not be checked.');
        state.providers = {
          known:true,
          email:settings.external.email === true,
          facebook:settings.external.facebook === true,
          phone:settings.external.phone === true,
          whatsapp:settings.external.phone === true && ['twilio','twilio_verify'].includes(settings.sms_provider),
          signupEnabled:settings.disable_signup === false,
          confirmationRequired:settings.mailer_autoconfirm === false,
          // This setting is not exposed by the public Auth settings endpoint.
          manualLinking:null
        };
      } catch {
        state.providers = {...state.providers,known:false};
      } finally {
        clearTimeout(timeout);
        announce('PROVIDERS');
      }
      return {...state.providers};
    })().finally(()=>{providerTask=null;});
    return providerTask;
  }
  async function loadProfile() {
    if (!client || !state.user) return null;
    const id = state.user.id;
    if (profileTask && profileTaskUser === id) return profileTask;
    const version = epoch;
    profileTaskUser = id;
    const task = (async()=>{
      const [profileResult,roleResult] = await Promise.all([
        client.from('customer_profiles').select(PROFILE_FIELDS).eq('user_id',id).maybeSingle(),
        client.from('user_roles').select('role').eq('user_id',id).maybeSingle()
      ]);
      if (version !== epoch || state.user?.id !== id) return null;
      if (profileResult.error) throw profileResult.error;
      state.profile = profileResult.data || null;
      state.role = !roleResult.error ? roleResult.data?.role || null : null;
      announce('PROFILE');
      return state.profile;
    })();
    profileTask = task;
    try { return await task; }
    finally { if (profileTask === task) { profileTask=null; profileTaskUser=null; } }
  }
  async function afterSignIn(data) {
    if (data?.session) {
      useSession(data.session);
      state.error = null;
      await loadProfile().catch(error=>{state.error=safeError(error);});
      announce('SIGNED_IN');
    }
    return data;
  }
  async function allowProvider(name) {
    await requireClient();
    if (!state.providers.known) await refreshProviders();
    if (!state.providers.known) throw authError('provider_settings_unavailable','Sign-in options could not be checked. Try again.');
    if (state.providers[name] !== true) throw authError(name+'_disabled','This sign-in method has not been enabled yet.');
  }

  const api = {
    ready:null,
    getState:snapshot,
    sanitizeNext,
    consumeNext,
    normalizePhone,
    refreshProviders,
    get client() { return client; },
    async getSession() {
      await requireClient();
      const data = throwIfError(await client.auth.getSession());
      useSession(data?.session);
      return session;
    },
    async getAccessToken() { return (await api.getSession())?.access_token || null; },
    async getUser() {
      await requireSession();
      const data = throwIfError(await client.auth.getUser());
      state.user = data.user;
      return state.user;
    },
    async getProfile() { await requireSession(); return loadProfile(); },
    async getRole() { await api.getProfile(); return state.role; },
    async signUp({email,password,fullName='',next}={}) {
      await requireClient();
      if (state.providers.known && (!state.providers.email || !state.providers.signupEnabled)) throw authError('signup_disabled','Account creation is not available at the moment.');
      const full_name = String(fullName || '').trim();
      if (full_name.length > 100) throw authError('invalid_name','Your name must be 100 characters or fewer.');
      rememberNext(next);
      const data = throwIfError(await client.auth.signUp({email:normalizeEmail(email),password:normalizePassword(password),options:{data:{full_name},emailRedirectTo:returnUrl()}}));
      return afterSignIn(data);
    },
    async signIn({email,password,next}={}) {
      await requireClient();
      if (typeof password !== 'string' || !password) throw authError('invalid_credentials','Enter your email address and password.');
      rememberNext(next);
      const data = throwIfError(await client.auth.signInWithPassword({email:normalizeEmail(email),password}));
      return afterSignIn(data);
    },
    async resetPassword(email) {
      await requireClient();
      throwIfError(await client.auth.resetPasswordForEmail(normalizeEmail(email),{redirectTo:returnUrl()}));
      return {sent:true};
    },
    async updatePassword(password) {
      await requireSession();
      const data = throwIfError(await client.auth.updateUser({password:normalizePassword(password)}));
      state.user = data.user;
      state.recovery = false;
      announce('PASSWORD_UPDATED');
      return data.user;
    },
    async signInWithFacebook({next}={}) {
      await allowProvider('facebook');
      rememberNext(next);
      return throwIfError(await client.auth.signInWithOAuth({provider:'facebook',options:{redirectTo:returnUrl(),scopes:'email'}}));
    },
    async linkFacebook({next}={}) {
      await requireSession();
      await allowProvider('facebook');
      rememberNext(next);
      return throwIfError(await client.auth.linkIdentity({provider:'facebook',options:{redirectTo:returnUrl(),scopes:'email'}}));
    },
    async sendWhatsAppOtp(phone) {
      await allowProvider('whatsapp');
      const normalized = normalizePhone(phone);
      throwIfError(await client.auth.signInWithOtp({phone:normalized,options:{channel:'whatsapp',shouldCreateUser:state.providers.signupEnabled !== false}}));
      return {phone:normalized,sent:true};
    },
    async verifyWhatsAppOtp({phone,token}={}) {
      await allowProvider('whatsapp');
      const normalizedToken = digits(token).trim();
      if (!/^\d{6}$/.test(normalizedToken)) throw authError('invalid_otp','Enter the six-digit code you received.');
      const data = throwIfError(await client.auth.verifyOtp({phone:normalizePhone(phone),token:normalizedToken,type:'sms'}));
      return afterSignIn(data);
    },
    async updateProfile(values={}) {
      await requireSession();
      if (!values || typeof values !== 'object' || Array.isArray(values)) throw authError('invalid_profile','Enter valid profile details.');
      const updates = {};
      for (const [field,value] of Object.entries(values)) {
        if (!Object.hasOwn(EDITABLE_FIELDS,field)) throw authError('protected_profile_field','This profile field is managed by your sign-in provider.');
        if (typeof value !== 'string') throw authError('invalid_profile','Enter valid profile details.');
        const cleaned = value.trim();
        if (cleaned.length > EDITABLE_FIELDS[field]) throw authError('invalid_profile','One of your profile fields is too long.');
        if (field === 'website' && cleaned) {
          try {
            const url = new URL(cleaned);
            if (url.protocol !== 'https:' || url.username || url.password) throw new Error();
          } catch { throw authError('invalid_website','Enter a complete HTTPS website address.'); }
        }
        updates[field] = cleaned;
      }
      if (!Object.keys(updates).length) return api.getProfile();
      const id = state.user.id;
      const version = epoch;
      const data = throwIfError(await client.from('customer_profiles').update(updates).eq('user_id',id).select(PROFILE_FIELDS).maybeSingle());
      if (!data) throw authError('profile_unavailable','Your profile is not available yet. Try again shortly.');
      if (version === epoch && state.user?.id === id) { state.profile=data; announce('PROFILE'); }
      return data;
    },
    async signOut() {
      await requireClient();
      throwIfError(await client.auth.signOut({scope:'local'}));
      useSession(null);
      state.error = null;
      try { sessionStorage.removeItem(NEXT_KEY); } catch { /* Storage may be blocked. */ }
      announce('SIGNED_OUT');
    }
  };
  window.SafaAuth = api;

  api.ready = (async()=>{
    const providers = refreshProviders();
    try {
      if (!window.supabase?.createClient) throw authError('sdk_unavailable','Authentication could not load. Refresh the page and try again.');
      const next = new URLSearchParams(window.location.search).get('next');
      if (next) rememberNext(next);
      client = window.supabase.createClient(SUPABASE_URL,PUBLISHABLE_KEY,{
        auth:{storageKey:STORAGE_KEY,persistSession:true,autoRefreshToken:true,flowType:'pkce',detectSessionInUrl:window.location.pathname.replace(/\/+$/,'') === '/account'}
      });
      client.auth.onAuthStateChange((event,value)=>{
        useSession(value);
        if (event === 'PASSWORD_RECOVERY') state.recovery = true;
        if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') state.error = null;
        announce(event);
        // Supabase holds an auth lock during callbacks; defer database reads until it exits.
        if (value && ['INITIAL_SESSION','SIGNED_IN','USER_UPDATED','PASSWORD_RECOVERY'].includes(event)) setTimeout(()=>{
          loadProfile().catch(error=>{state.error=safeError(error);announce('PROFILE_ERROR');});
        },0);
      });
      const initialized = await client.auth.initialize();
      if (initialized.error) state.error = safeError(initialized.error);
      const data = throwIfError(await client.auth.getSession());
      useSession(data?.session);
      if (session) {
        const verified = throwIfError(await client.auth.getUser());
        state.user = verified.user;
        await loadProfile();
      }
    } catch (error) {
      state.error = safeError(error);
    } finally {
      await providers;
      state.loading = false;
      announce('READY');
    }
    return snapshot();
  })();
})();
