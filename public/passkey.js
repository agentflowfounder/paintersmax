/* Passkey helpers for the sign-in page and "Your sign-in" (D68 Build 2). */
(function () {
  var u8 = function (s) { s = s.replace(/-/g, '+').replace(/_/g, '/'); while (s.length % 4) s += '='; var b = atob(s), o = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) o[i] = b.charCodeAt(i); return o; };
  var b64 = function (buf) { var b = new Uint8Array(buf), s = ''; for (var i = 0; i < b.length; i++) s += String.fromCharCode(b[i]); return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, ''); };
  var post = function (url, body) { return fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, credentials: 'same-origin', body: JSON.stringify(body || {}) }).then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { j._ok = r.ok; return j; }); }); };
  var supported = function () { return !!(window.PublicKeyCredential && navigator.credentials && navigator.credentials.create); };
  window.pmPasskey = {
    supported: supported,
    signIn: function () {
      return post('/api/passkey/login/options').then(function (o) {
        if (!o.challenge) throw new Error(o.error || 'No passkey sign-in right now.');
        return navigator.credentials.get({ publicKey: { challenge: u8(o.challenge), rpId: o.rpId, timeout: o.timeout, userVerification: 'preferred', allowCredentials: [] } });
      }).then(function (c) {
        return post('/api/passkey/login/verify', { id: c.id, clientDataJSON: b64(c.response.clientDataJSON), authenticatorData: b64(c.response.authenticatorData), signature: b64(c.response.signature) });
      }).then(function (r) {
        if (!r.ok) throw new Error(r.error || 'That passkey was not accepted.');
        try { localStorage.setItem('pm_has_passkey', '1'); } catch (e) {}
        return r.next || '/dashboard';
      });
    },
    add: function (name) {
      return post('/api/passkey/register/options').then(function (o) {
        if (!o.challenge) throw new Error(o.error || 'Passkeys are not available on your plan.');
        return navigator.credentials.create({ publicKey: {
          challenge: u8(o.challenge), rp: o.rp, user: { id: u8(o.user.id), name: o.user.name, displayName: o.user.displayName },
          pubKeyCredParams: o.pubKeyCredParams, authenticatorSelection: o.authenticatorSelection, attestation: 'none', timeout: o.timeout,
          excludeCredentials: (o.excludeCredentials || []).map(function (x) { return { type: 'public-key', id: u8(x.id) }; })
        } });
      }).then(function (c) {
        return post('/api/passkey/register/verify', { name: name, clientDataJSON: b64(c.response.clientDataJSON), attestationObject: b64(c.response.attestationObject) });
      }).then(function (r) {
        if (!r.ok) throw new Error(r.error || 'That passkey could not be saved.');
        try { localStorage.setItem('pm_has_passkey', '1'); } catch (e) {}
        return true;
      });
    }
  };
})();
