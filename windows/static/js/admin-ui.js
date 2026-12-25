/*
 * Behaviour of the admin frame (templates/admin/base.html): colour scheme,
 * sidebar, command palette, confirmation dialog, unsaved-changes guard, alert
 * badge. Page scripts may use window.adminConfirm(text, options).
 */
(function () {
    'use strict';

    var root = document.documentElement;

    function each(list, fn) { Array.prototype.forEach.call(list, fn); }
    function store(key, value) { try { localStorage.setItem(key, value); } catch (e) { /* private mode */ } }

    /* ---- Colour scheme ---- */

    var systemDark = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
    var schemeButtons = document.querySelectorAll('[data-admin-scheme-set]');

    function applyScheme(scheme) {
        var dark = scheme === 'dark' || (scheme !== 'light' && systemDark && systemDark.matches);
        root.setAttribute('data-bs-theme', dark ? 'dark' : 'light');
        root.setAttribute('data-admin-scheme', scheme);
        each(schemeButtons, function (button) {
            var on = button.getAttribute('data-admin-scheme-set') === scheme;
            button.classList.toggle('active', on);
            button.setAttribute('aria-pressed', String(on));
        });
    }

    applyScheme(root.getAttribute('data-admin-scheme') || 'auto');
    each(schemeButtons, function (button) {
        button.addEventListener('click', function () {
            var scheme = button.getAttribute('data-admin-scheme-set');
            store('ddo.admin.scheme', scheme);
            applyScheme(scheme);
        });
    });
    if (systemDark && systemDark.addEventListener) {
        systemDark.addEventListener('change', function () { applyScheme(root.getAttribute('data-admin-scheme') || 'auto'); });
    }

    /* ---- Sidebar ---- */

    each(document.querySelectorAll('[data-admin-sidebar-toggle]'), function (button) {
        function sync() { button.setAttribute('aria-expanded', String(root.getAttribute('data-admin-sidebar') !== 'hidden')); }
        button.addEventListener('click', function () {
            var hide = root.getAttribute('data-admin-sidebar') !== 'hidden';
            if (hide) { root.setAttribute('data-admin-sidebar', 'hidden'); } else { root.removeAttribute('data-admin-sidebar'); }
            store('ddo.admin.sidebar', hide ? 'hidden' : '');
            sync();
        });
        sync();
    });

    // Only a person's own click is remembered: the toggle event also fires for
    // sections the server opened because they contain the current page.
    each(document.querySelectorAll('.admin-nav details > summary'), function (summary) {
        summary.addEventListener('click', function () {
            var section = summary.parentNode, state = {};
            try { state = JSON.parse(localStorage.getItem('ddo.admin.sections') || '{}') || {}; } catch (e) { /* start over */ }
            state[section.getAttribute('data-section')] = !section.open;
            store('ddo.admin.sections', JSON.stringify(state));
        });
    });

    /* ---- Confirmation ---- */

    var confirmBox = document.getElementById('adminConfirm');

    // Resolves to true or false. options: { danger: bool, ok: 'button label' }.
    window.adminConfirm = function (text, options) {
        options = options || {};
        if (!confirmBox || !confirmBox.showModal || confirmBox.open) {
            return Promise.resolve(window.confirm(text));
        }
        return new Promise(function (resolve) {
            var ok = confirmBox.querySelector('[value="ok"]');
            confirmBox.querySelector('#adminConfirmText').textContent = text;
            ok.textContent = options.ok || confirmBox.getAttribute(options.danger ? 'data-delete' : 'data-ok');
            ok.className = 'btn ' + (options.danger ? 'btn-danger' : 'btn-primary');
            confirmBox.returnValue = '';
            confirmBox.addEventListener('close', function () { resolve(confirmBox.returnValue === 'ok'); }, { once: true });
            confirmBox.showModal();
        });
    };

    // A form asks before it is sent when the form or the pressed button has
    // data-confirm, or when it deletes something. data-no-confirm opts out.
    var confirmed = null;
    document.addEventListener('submit', function (event) {
        var form = event.target;
        if (confirmed === form) { confirmed = null; return; }
        if (form.hasAttribute('data-no-confirm') || form.getAttribute('method') === 'dialog') { return; }
        var button = event.submitter || null;
        var deletes = /\/delete(\/|$)/.test(form.getAttribute('action') || '');
        var text = (button && button.getAttribute('data-confirm')) || form.getAttribute('data-confirm') ||
            (deletes && confirmBox ? confirmBox.getAttribute('data-delete-text') : '');
        if (!text) { return; }
        event.preventDefault();
        event.stopImmediatePropagation();
        var label = (button && button.getAttribute('data-confirm-ok')) || form.getAttribute('data-confirm-ok') || '';
        window.adminConfirm(text, { danger: deletes || !!(button && /btn-(outline-)?danger/.test(button.className)), ok: label }).then(function (yes) {
            if (!yes) { return; }
            confirmed = form;
            if (form.requestSubmit) { form.requestSubmit(button || undefined); } else { form.submit(); }
            confirmed = null;
        });
    }, true);

    /* ---- Unsaved changes: <form data-unsaved-guard> ---- */

    var guarded = 'form[data-unsaved-guard]';

    // For scripts that change a form without an input event (moving a row,
    // removing a picture). from: the form or anything inside it.
    window.adminMarkChanged = function (from) {
        var form = from && from.closest ? from.closest(guarded) : null;
        if (form) { form.classList.add('is-dirty'); }
    };
    // For scripts that save and then leave the page on their own.
    window.adminMarkSaved = function () {
        each(document.querySelectorAll(guarded), function (form) { form.classList.remove('is-dirty'); });
    };

    // Set by the server on a refused save: the text exists on this page only.
    each(document.querySelectorAll(guarded + '[data-unsaved="true"]'), window.adminMarkChanged);

    // Events sent by scripts count only after the first click or key press:
    // what happens while the page is being set up is not the user's change.
    var used = false;
    ['pointerdown', 'keydown', 'click', 'drop'].forEach(function (name) {
        window.addEventListener(name, function () { used = true; }, true);
    });
    ['input', 'change'].forEach(function (name) {
        document.addEventListener(name, function (event) {
            if (event.isTrusted || used) { window.adminMarkChanged(event.target); }
        });
    });
    // On the bubbling phase, so a submission stopped above does not count. Only
    // the submitted form is saved. Deleting the record settles all of them.
    document.addEventListener('submit', function (event) {
        var form = event.target;
        if (event.defaultPrevented || form.getAttribute('method') === 'dialog') { return; }
        if (/\/delete(\/|$)/.test(form.getAttribute('action') || '')) { window.adminMarkSaved(); }
        form.classList.remove('is-dirty');
    });
    window.addEventListener('beforeunload', function (event) {
        if (document.querySelector(guarded + '.is-dirty')) { event.preventDefault(); event.returnValue = ''; }
    });

    /* ---- Dialogs opened by a script: give the focus back on closing ---- */

    var openers = [];
    document.addEventListener('show.bs.modal', function (event) {
        openers.push({ modal: event.target, from: document.activeElement });
    });
    document.addEventListener('hidden.bs.modal', function (event) {
        openers = openers.filter(function (opener) {
            if (opener.modal !== event.target) { return true; }
            var active = document.activeElement;
            if ((!active || active === document.body || opener.modal.contains(active)) && opener.from && opener.from.isConnected) { opener.from.focus(); }
            return false;
        });
    });

    /* ---- One-off messages: a reload must not show them again ---- */

    if (window.URLSearchParams && window.history.replaceState && /[?&](flash|error)=/.test(location.search)) {
        var params = new URLSearchParams(location.search);
        params.delete('flash');
        params.delete('error');
        var query = params.toString();
        window.history.replaceState(window.history.state, '', location.pathname + (query ? '?' + query : '') + location.hash);
    }

    /* ---- Command palette ---- */

    var jump = document.getElementById('adminJump');
    if (jump && jump.showModal) {
        var input = jump.querySelector('input'), list = jump.querySelector('ul'), empty = jump.querySelector('.admin-jump__empty');
        var active = 0;

        function plain(text) {
            text = text.toLowerCase();
            return text.normalize ? text.normalize('NFD').replace(/[\u0300-\u036f]/g, '') : text;
        }

        // Read from the menus at opening time: an entry hidden for lack of
        // permission is not offered here either.
        function entries() {
            var found = [], seen = {};
            each(document.querySelectorAll('.admin-nav a, [data-admin-create] li a, [data-admin-account] a.dropdown-item'), function (link) {
                if (link.closest('.d-none') || seen[link.getAttribute('href')]) { return; }
                seen[link.getAttribute('href')] = true;
                var label = link.querySelector('span') || link, icon = link.querySelector('i');
                var parent = link.parentNode.parentNode.closest('li'), section = link.closest('details');
                if (parent && !icon) { icon = parent.querySelector('i'); }
                found.push({
                    url: link.getAttribute('href'),
                    label: label.textContent.trim(),
                    icon: icon ? icon.className : 'bi bi-arrow-right-short',
                    group: parent ? parent.querySelector('a span').textContent.trim() : section ? section.querySelector('summary').textContent.trim() : ''
                });
            });
            return found;
        }

        var known = [];

        function select(index) {
            var options = list.children;
            if (!options.length) { input.removeAttribute('aria-activedescendant'); return; }
            active = (index + options.length) % options.length;
            each(options, function (option, i) { option.setAttribute('aria-selected', String(i === active)); });
            input.setAttribute('aria-activedescendant', options[active].id);
            options[active].scrollIntoView({ block: 'nearest' });
        }

        function render() {
            var words = plain(input.value).split(/\s+/).filter(Boolean);
            var matches = known.filter(function (entry) {
                var text = plain(entry.label + ' ' + entry.group);
                return words.every(function (word) { return text.indexOf(word) !== -1; });
            });
            if (words.length) {
                // A page whose own name starts with the query comes first.
                matches.sort(function (a, b) {
                    return (plain(a.label).indexOf(words[0]) === 0 ? 0 : 1) - (plain(b.label).indexOf(words[0]) === 0 ? 0 : 1);
                });
                if (known.some(function (entry) { return entry.url === '/admin/articles'; })) {
                    matches.push({
                        url: '/admin/articles?q=' + encodeURIComponent(input.value.trim()),
                        label: jump.getAttribute('data-articles').replace('%s', function () { return input.value.trim(); }),
                        icon: 'bi bi-search', group: ''
                    });
                }
            }
            list.textContent = '';
            matches.forEach(function (entry, i) {
                var item = document.createElement('li'), link = document.createElement('a'), icon = document.createElement('i'), label = document.createElement('span');
                item.id = 'adminJump-' + i;
                item.setAttribute('role', 'option');
                link.href = entry.url;
                link.tabIndex = -1;
                icon.className = entry.icon;
                icon.setAttribute('aria-hidden', 'true');
                label.textContent = entry.label;
                link.appendChild(icon);
                link.appendChild(label);
                if (entry.group) {
                    var group = document.createElement('small');
                    group.textContent = entry.group;
                    link.appendChild(group);
                }
                item.appendChild(link);
                item.addEventListener('mousemove', function () { if (active !== i) { select(i); } });
                list.appendChild(item);
            });
            empty.hidden = matches.length > 0;
            select(0);
        }

        function open() {
            if (jump.open || document.querySelector('dialog[open], .modal.show')) { return; }
            known = entries();
            input.value = '';
            jump.showModal();
            render();
            input.focus();
        }

        each(document.querySelectorAll('[data-admin-jump]'), function (button) { button.addEventListener('click', open); });
        document.addEventListener('keydown', function (event) {
            if ((event.ctrlKey || event.metaKey) && !event.shiftKey && !event.altKey && String(event.key).toLowerCase() === 'k') {
                event.preventDefault();
                if (jump.open) { jump.close(); } else { open(); }
            }
        });
        input.addEventListener('input', render);
        input.addEventListener('keydown', function (event) {
            if (event.key === 'ArrowDown') { event.preventDefault(); select(active + 1); }
            if (event.key === 'ArrowUp') { event.preventDefault(); select(active - 1); }
            if (event.key === 'Enter' && list.children[active]) { event.preventDefault(); list.children[active].firstChild.click(); }
        });
        // A click on the backdrop closes the palette.
        jump.addEventListener('click', function (event) { if (event.target === jump) { jump.close(); } });
        each(document.querySelectorAll('[data-admin-jump] kbd'), function (key) {
            if (/Mac|iPhone|iPad/.test(navigator.platform || '')) { key.textContent = '⌘ K'; }
        });
    }

    /* ---- Unacknowledged security alerts (60 s poll, silent on failure) ---- */

    function refreshAlerts() {
        if (document.hidden || !window.fetch) { return; }
        fetch('/admin/audit/alerts/badge', { credentials: 'same-origin' })
            .then(function (response) { return response.ok ? response.json() : null; })
            .then(function (data) {
                if (!data) { return; }
                each(document.querySelectorAll('[data-audit-badge]'), function (badge) {
                    badge.hidden = !(data.count > 0);
                    badge.textContent = data.count > 99 ? '99+' : String(data.count);
                });
                each(document.querySelectorAll('[data-audit-alert]'), function (link) {
                    link.hidden = !(data.count > 0);
                    link.setAttribute('aria-label', link.title + ': ' + data.count);
                });
            })
            .catch(function () { /* the next round may succeed */ });
    }
    refreshAlerts();
    window.setInterval(refreshAlerts, 60000);
}());
