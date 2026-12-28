/**
 * Browser script of the hosted sign-in pages, served as a static file so the page's CSP
 * can forbid inline scripts. Plain ES2020: it is not compiled or bundled, so it must not
 * contain backticks or template placeholders.
 *
 * All text reaches the DOM through textContent, never as HTML.
 */
export const HOSTED_AUTH_SCRIPT = String.raw`
(function () {
  'use strict';

  var page = JSON.parse(document.getElementById('page-data').textContent);
  var config = page.config;
  var root = document.getElementById('app');
  var query = new URLSearchParams(location.search);
  var TEST_VERIFIER_KEY = 'mojobase_test_verifier';
  var LINK_REQUESTED_KEY = 'mojobase_link_requested';
  var RESEND_SECONDS = 60;

  var methods = {
    google: config.oAuthProviders.indexOf('google') !== -1,
    password: config.passwordSignInEnabled,
    code: config.emailCodeSignInEnabled && config.emailDeliveryAvailable,
    link: config.magicLinkSignInEnabled && config.emailDeliveryAvailable,
  };
  methods.email = methods.password || methods.code || methods.link;

  // ---------------------------------------------------------------- helpers

  function h(tag, props) {
    var el = document.createElement(tag);
    Object.keys(props || {}).forEach(function (key) {
      if (key === 'onclick' || key === 'onsubmit') {
        el.addEventListener(key.slice(2), props[key]);
      } else if (key in el && key !== 'list') {
        el[key] = props[key];
      } else {
        el.setAttribute(key, props[key]);
      }
    });
    for (var i = 2; i < arguments.length; i++) {
      if (arguments[i]) {
        el.append(arguments[i]);
      }
    }
    return el;
  }

  function show() {
    root.replaceChildren.apply(root, Array.prototype.filter.call(arguments, Boolean));
    var field = root.querySelector('input:not([type=hidden])');
    if (field) {
      field.focus();
    }
  }

  function heading(title, subtitle) {
    return h('header', {}, h('h1', { textContent: title }), h('p', { className: 'subtitle', textContent: subtitle }));
  }

  function linkButton(text, onclick) {
    return h('button', { type: 'button', className: 'link', textContent: text, onclick: onclick });
  }

  function storage(action) {
    // Storage can be blocked by the browser; every use of it here has a fallback.
    try {
      return action(window.localStorage);
    } catch (error) {
      return null;
    }
  }

  async function api(path, body, headers) {
    var response;
    try {
      response = await fetch('/api/auth' + path, {
        method: body ? 'POST' : 'GET',
        headers: Object.assign(body ? { 'Content-Type': 'application/json' } : {}, headers),
        body: body ? JSON.stringify(body) : undefined,
        credentials: 'omit',
      });
    } catch (error) {
      throw new Error('We could not reach the server. Check your connection and try again.');
    }
    var data = await response.json().catch(function () {
      return {};
    });
    if (!response.ok) {
      var failure = new Error(data.message || 'Something went wrong. Please try again.');
      failure.code = data.error;
      failure.status = response.status;
      throw failure;
    }
    return data;
  }

  function errorBox() {
    return h('p', { className: 'error', role: 'alert', hidden: true });
  }

  /** Runs an action with the page's buttons locked, putting a failure into the error box. */
  async function run(box, action) {
    var buttons = Array.prototype.filter.call(root.querySelectorAll('button'), function (button) {
      return !button.disabled;
    });
    box.hidden = true;
    buttons.forEach(function (button) {
      button.disabled = true;
    });
    try {
      await action();
    } catch (error) {
      box.textContent = error.message;
      box.hidden = false;
    } finally {
      buttons.forEach(function (button) {
        button.disabled = false;
      });
    }
  }

  // ----------------------------------------------------------- redirect target

  function base64Url(bytes) {
    return btoa(String.fromCharCode.apply(null, bytes))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
      .replace(/=+$/, '');
  }

  var testTarget;

  /** The app that asked for the sign-in, or this page itself when opened on its own. */
  async function target() {
    if (page.target) {
      return page.target;
    }
    if (!testTarget) {
      if (!window.crypto || !crypto.subtle) {
        throw new Error('Trying out sign-in needs HTTPS or localhost.');
      }
      var verifier = base64Url(crypto.getRandomValues(new Uint8Array(32)));
      var digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
      storage(function (store) {
        store.setItem(TEST_VERIFIER_KEY, verifier);
      });
      testTarget = {
        redirectUri: location.origin + '/auth/signed-in',
        codeChallenge: base64Url(new Uint8Array(digest)),
      };
    }
    return testTarget;
  }

  function pageUrl(path) {
    var url = new URL(path, location.origin);
    if (page.target) {
      url.searchParams.set('redirect_uri', page.target.redirectUri);
      url.searchParams.set('code_challenge', page.target.codeChallenge);
    }
    return url.toString();
  }

  function leaveFor(url) {
    show(h('p', { className: 'subtitle', textContent: 'Taking you to the app…' }));
    location.replace(url);
  }

  async function finish(session) {
    var to = await target();
    var result = await api('/hosted/complete', {
      refreshToken: session.refreshToken,
      redirectTo: to.redirectUri,
      codeChallenge: to.codeChallenge,
    });
    leaveFor(result.redirectTo);
  }

  // ------------------------------------------------------------------- fields

  function emailField(value) {
    return h('input', {
      type: 'email',
      name: 'email',
      autocomplete: 'email',
      required: true,
      value: value || '',
      placeholder: 'you@example.com',
    });
  }

  function passwordRules() {
    var rules = ['at least ' + config.passwordMinLength + ' characters'];
    if (config.requireNumber) rules.push('a number');
    if (config.requireLowercase) rules.push('a lowercase letter');
    if (config.requireUppercase) rules.push('an uppercase letter');
    if (config.requireSpecialChar) rules.push('a special character');
    return 'Use ' + rules.join(', ') + '.';
  }

  function newPasswordField() {
    return h('input', {
      type: 'password',
      name: 'new-password',
      autocomplete: 'new-password',
      required: true,
      minLength: config.passwordMinLength,
    });
  }

  function googleButton(box) {
    var ns = 'http://www.w3.org/2000/svg';
    var icon = document.createElementNS(ns, 'svg');
    icon.setAttribute('viewBox', '0 0 18 18');
    icon.setAttribute('width', '18');
    icon.setAttribute('height', '18');
    icon.setAttribute('aria-hidden', 'true');
    [
      ['#4285F4', 'M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92a8.78 8.78 0 0 0 2.68-6.62z'],
      ['#34A853', 'M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.7H.96v2.33A9 9 0 0 0 9 18z'],
      ['#FBBC05', 'M3.97 10.72a5.4 5.4 0 0 1 0-3.44V4.95H.96a9 9 0 0 0 0 8.1l3.01-2.33z'],
      ['#EA4335', 'M9 3.58c1.32 0 2.5.45 3.44 1.35l2.58-2.59A9 9 0 0 0 .96 4.95l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58z'],
    ].forEach(function (part) {
      var path = document.createElementNS(ns, 'path');
      path.setAttribute('fill', part[0]);
      path.setAttribute('d', part[1]);
      icon.append(path);
    });
    return h(
      'button',
      {
        type: 'button',
        className: 'secondary',
        onclick: function () {
          run(box, async function () {
            var to = await target();
            var result = await api(
              '/oauth/google?' +
                new URLSearchParams({ redirect_uri: to.redirectUri, code_challenge: to.codeChallenge })
            );
            location.assign(result.authUrl);
          });
        },
      },
      icon,
      'Continue with Google'
    );
  }

  // ------------------------------------------------------- passwordless senders

  async function sendCode(email) {
    await api('/email/send-otp', { email: email });
    showCode({
      email: email,
      intro: 'Enter the 6-digit code we sent to ' + email + '.',
      submit: async function (code) {
        await finish(
          await api('/sessions?client_type=mobile', { method: 'otp', email: email, otp: code })
        );
      },
      resend: function () {
        return api('/email/send-otp', { email: email });
      },
    });
  }

  async function sendLink(email) {
    var to = await target();
    var send = function () {
      return api('/email/send-magic-link', {
        email: email,
        redirectTo: to.redirectUri,
        codeChallenge: to.codeChallenge,
      });
    };
    await send();
    storage(function (store) {
      store.setItem(LINK_REQUESTED_KEY, String(Date.now()));
    });
    showInbox({
      email: email,
      intro: 'We sent a sign-in link to ' + email + '. Open it in this browser.',
      resend: send,
    });
  }

  function verificationTarget() {
    return config.verifyEmailMethod === 'link' ? pageUrl('/auth/sign-in') : undefined;
  }

  function resendVerification(email) {
    return api('/email/send-verification', { email: email, redirectTo: verificationTarget() });
  }

  function showVerification(email) {
    if (config.verifyEmailMethod === 'link') {
      showInbox({
        email: email,
        intro: 'We sent a verification link to ' + email + '. Open it to finish, then sign in.',
        resend: function () {
          return resendVerification(email);
        },
      });
      return;
    }
    showCode({
      email: email,
      intro: 'To verify your email, enter the 6-digit code we sent to ' + email + '.',
      submit: async function (code) {
        await finish(await api('/email/verify?client_type=mobile', { email: email, otp: code }));
      },
      resend: function () {
        return resendVerification(email);
      },
    });
  }

  // ------------------------------------------------------------------ screens

  function resendButton(box, send) {
    var button = linkButton('', function () {
      run(box, send).then(function () {
        if (box.hidden) {
          countDown();
        }
      });
    });
    function countDown() {
      var left = RESEND_SECONDS;
      button.disabled = true;
      (function tick() {
        button.textContent = left ? 'Send again in ' + left + 's' : 'Send again';
        button.disabled = left > 0;
        if (left-- > 0) {
          setTimeout(tick, 1000);
        }
      })();
    }
    countDown();
    return button;
  }

  function showCode(options) {
    var box = errorBox();
    var code = h('input', {
      className: 'code',
      name: 'code',
      inputMode: 'numeric',
      autocomplete: 'one-time-code',
      pattern: '[0-9]{6}',
      maxLength: 6,
      required: true,
      title: 'The 6-digit code from the email',
    });
    show(
      heading('Check your email', options.intro),
      box,
      h(
        'form',
        {
          onsubmit: function (event) {
            event.preventDefault();
            run(box, function () {
              return options.submit(code.value);
            });
          },
        },
        h('label', {}, 'Code', code),
        h('button', { className: 'primary', textContent: 'Continue' })
      ),
      h(
        'div',
        { className: 'actions' },
        resendButton(box, options.resend),
        linkButton('Use another email', function () {
          showForm(page.view === 'sign-up' ? 'sign-up' : 'sign-in', options.email);
        })
      )
    );
  }

  function showInbox(options) {
    var box = errorBox();
    show(
      heading('Check your email', options.intro),
      box,
      h(
        'div',
        { className: 'actions' },
        resendButton(box, options.resend),
        linkButton('Back to sign in', function () {
          showForm('sign-in', options.email);
        })
      )
    );
  }

  function showForm(view, emailValue, notice) {
    page.view = view;
    history.replaceState(null, '', pageUrl('/auth/' + view));

    var signingUp = view === 'sign-up';
    var app = config.appName;
    var title = signingUp
      ? 'Create your account'
      : app
        ? 'Sign in to ' + app
        : 'Sign in';
    var subtitle = signingUp
      ? app
        ? 'to continue to ' + app
        : 'It only takes a moment.'
      : 'Welcome back.';
    var switcher =
      signingUp || !config.disableSignup
        ? h(
            'p',
            { className: 'switch' },
            signingUp ? 'Already have an account? ' : 'New here? ',
            linkButton(signingUp ? 'Sign in' : 'Create an account', function () {
              showForm(signingUp ? 'sign-in' : 'sign-up', email.value);
            })
          )
        : null;

    var box = errorBox();
    var email = emailField(emailValue);

    if (signingUp && config.disableSignup) {
      show(heading('Sign-ups are closed', 'New accounts can not be created right now.'), switcher);
      return;
    }
    if (!methods.google && !methods.email) {
      show(heading(title, 'No sign-in method is switched on for this project yet.'));
      return;
    }

    var password = null;
    var form = null;
    if (methods.email) {
      var passwordless = [];
      if (methods.code) {
        passwordless.push({ label: 'Email me a code', send: sendCode });
      }
      if (methods.link) {
        passwordless.push({ label: 'Email me a sign-in link', send: sendLink });
      }
      var primary = methods.password
        ? { label: signingUp ? 'Create account' : 'Sign in' }
        : passwordless.shift();

      if (methods.password) {
        password = signingUp
          ? newPasswordField()
          : h('input', {
              type: 'password',
              name: 'password',
              autocomplete: 'current-password',
              required: true,
            });
      }

      form = h(
        'form',
        {
          onsubmit: function (event) {
            event.preventDefault();
            run(box, function () {
              if (primary.send) {
                return primary.send(email.value);
              }
              return signingUp
                ? passwordSignUp(email.value, password.value)
                : passwordSignIn(email.value, password.value);
            });
          },
        },
        h('label', {}, 'Email', email),
        password &&
          h(
            'label',
            {},
            'Password',
            password,
            signingUp && h('p', { className: 'hint', textContent: passwordRules() })
          ),
        h('button', { className: 'primary', textContent: primary.label })
      );

      passwordless.forEach(function (option) {
        form.append(
          h('button', {
            type: 'button',
            className: 'secondary',
            textContent: option.label,
            onclick: function () {
              if (email.reportValidity()) {
                run(box, function () {
                  return option.send(email.value);
                });
              }
            },
          })
        );
      });
    }

    show(
      heading(title, subtitle),
      notice && h('p', { className: 'notice', role: 'status', textContent: notice }),
      box,
      methods.google && googleButton(box),
      methods.google && form && h('div', { className: 'divider', textContent: 'or' }),
      form,
      methods.password &&
        !signingUp &&
        config.emailDeliveryAvailable &&
        h(
          'div',
          { className: 'actions' },
          linkButton('Forgot your password?', function () {
            showForgot(email.value);
          })
        ),
      switcher
    );
    document.title = title;
  }

  async function passwordSignIn(email, password) {
    var session;
    try {
      session = await api('/sessions?client_type=mobile', {
        method: 'password',
        email: email,
        password: password,
      });
    } catch (error) {
      if (error.status === 403 && error.code === 'FORBIDDEN' && config.requireEmailVerification) {
        await resendVerification(email);
        showVerification(email);
        return;
      }
      if (error.status === 401) {
        throw new Error('That email and password do not match.');
      }
      throw error;
    }
    await finish(session);
  }

  async function passwordSignUp(email, password) {
    var result;
    try {
      result = await api(
        '/users?client_type=mobile',
        { email: email, password: password, redirectTo: verificationTarget() },
        { Authorization: 'Bearer ' + page.anonKey }
      );
    } catch (error) {
      if (error.code === 'AUTH_EMAIL_EXISTS') {
        throw new Error('There is already an account for this email. Sign in instead.');
      }
      throw error;
    }
    if (result.requireEmailVerification) {
      showVerification(email);
      return;
    }
    await finish(result);
  }

  function showForgot(emailValue) {
    var box = errorBox();
    var email = emailField(emailValue);
    var byLink = config.resetPasswordMethod === 'link';
    var send = function (address) {
      return api('/email/send-reset-password', {
        email: address,
        redirectTo: byLink ? pageUrl('/auth/reset-password') : undefined,
      });
    };
    show(
      heading('Reset your password', 'We will email you a ' + (byLink ? 'link' : 'code') + ' to set a new one.'),
      box,
      h(
        'form',
        {
          onsubmit: function (event) {
            event.preventDefault();
            var address = email.value;
            run(box, async function () {
              await send(address);
              var resend = function () {
                return send(address);
              };
              if (byLink) {
                showInbox({
                  email: address,
                  intro: 'If ' + address + ' has an account, a reset link is on its way.',
                  resend: resend,
                });
                return;
              }
              showCode({
                email: address,
                intro: 'If ' + address + ' has an account, a 6-digit code is on its way.',
                submit: async function (code) {
                  var reset = await api('/email/exchange-reset-password-token', {
                    email: address,
                    code: code,
                  });
                  showNewPassword(reset.token, address);
                },
                resend: resend,
              });
            });
          },
        },
        h('label', {}, 'Email', email),
        h('button', { className: 'primary', textContent: byLink ? 'Email me a link' : 'Email me a code' })
      ),
      h(
        'div',
        { className: 'actions' },
        linkButton('Back to sign in', function () {
          showForm('sign-in', email.value);
        })
      )
    );
  }

  function showNewPassword(token, email) {
    var box = errorBox();
    var password = newPasswordField();
    show(
      heading('Choose a new password', passwordRules()),
      box,
      h(
        'form',
        {
          onsubmit: function (event) {
            event.preventDefault();
            run(box, async function () {
              await api('/email/reset-password', { newPassword: password.value, otp: token });
              if (email) {
                await passwordSignIn(email, password.value);
              } else {
                showForm('sign-in', '', 'Your password is changed. Sign in with the new one.');
              }
            });
          },
        },
        h('label', {}, 'New password', password),
        h('button', { className: 'primary', textContent: 'Save password' })
      )
    );
  }

  /** Lands here from the reset email, by way of the API's reset-password-link redirect. */
  function showResetLink() {
    var token = query.get('token');
    // Keep the single-use token out of the history and the address bar.
    history.replaceState(null, '', pageUrl('/auth/reset-password'));
    if (query.get('insforge_status') === 'error' || !token) {
      showForgot('');
      var box = root.querySelector('.error');
      box.textContent = 'That reset link no longer works. Request a new one.';
      box.hidden = false;
      return;
    }
    showNewPassword(token);
  }

  function showMagicLink() {
    var token = query.get('token');
    var box = errorBox();
    history.replaceState(null, '', '/auth/magic-link');

    async function open() {
      try {
        var result = await api('/email/verify-magic-link', { token: token });
        leaveFor(result.redirectTo);
      } catch (error) {
        if (error.status !== 400) {
          throw error;
        }
        show(
          heading(
            'This link no longer works',
            'Sign-in links work once and expire after 15 minutes. Go back to the app and ask for a new one.'
          )
        );
      }
    }

    show(
      heading('Finish signing in', config.appName ? 'Continue to ' + config.appName + '.' : 'Continue to the app.'),
      box,
      h('button', {
        type: 'button',
        className: 'primary',
        textContent: 'Continue',
        onclick: function () {
          run(box, open);
        },
      })
    );

    // Mail scanners may open the link in a real browser and would burn it, so only go
    // ahead without a click where the link was asked for.
    var requested = storage(function (store) {
      var at = Number(store.getItem(LINK_REQUESTED_KEY));
      store.removeItem(LINK_REQUESTED_KEY);
      return at;
    });
    if (requested && Date.now() - requested < 15 * 60 * 1000) {
      run(box, open);
    }
  }

  /** End of a sign-in the project owner tried out from the page itself. */
  async function showSignedIn() {
    var code = query.get('insforge_code');
    var failure = query.get('error');
    history.replaceState(null, '', '/auth/signed-in');
    var verifier = storage(function (store) {
      var value = store.getItem(TEST_VERIFIER_KEY);
      store.removeItem(TEST_VERIFIER_KEY);
      return value;
    });
    var again = h(
      'div',
      { className: 'actions' },
      h('a', { className: 'link', href: '/auth/sign-in', textContent: 'Back to sign in' })
    );

    try {
      if (failure) {
        throw new Error(failure);
      }
      if (!code || !verifier) {
        throw new Error('Open the link in the browser where you started signing in.');
      }
      var session = await api('/oauth/exchange?client_type=mobile', {
        code: code,
        code_verifier: verifier,
      });
      show(
        heading('It works', 'You signed in as ' + session.user.email + '.'),
        h('p', {
          className: 'notice',
          textContent:
            'This was a test sign-in, and the user now exists in this project. In your app, call auth.redirectToSignIn() to send people here and back.',
        }),
        again
      );
    } catch (error) {
      show(heading('Sign-in did not finish', error.message), again);
    }
  }

  // -------------------------------------------------------------------- start

  if (page.problem) {
    show(heading(page.problem.title, page.problem.message));
  } else if (page.view === 'magic-link') {
    showMagicLink();
  } else if (page.view === 'signed-in') {
    showSignedIn();
  } else if (page.view === 'reset-password') {
    showResetLink();
  } else {
    var notice = null;
    if (query.get('insforge_type') === 'verify_email') {
      notice =
        query.get('insforge_status') === 'success'
          ? 'Your email is verified. You can sign in now.'
          : 'That verification link no longer works. Sign in to get a new one.';
    }
    showForm(page.view, '', notice);
  }
})();
`;
