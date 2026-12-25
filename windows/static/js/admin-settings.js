/*
 * General and advanced settings (templates/admin/general_settings.html,
 * settings.html): section list, filter, character counters, saving with a
 * restart, self-update. The texts and the page's own address are in
 * window.adminSettings, set by the template.
 */
(function () {
    'use strict';

    var text = window.adminSettings;

    function each(list, fn) { Array.prototype.forEach.call(list, fn); }
    function byId(id) { return document.getElementById(id); }

    /* ---- Section list: marks the section being read ---- */

    var links = document.querySelectorAll('[data-gs-link]');
    var bar = document.querySelector('.admin-toc');
    var chosen = location.hash.slice(1), marked = '';

    function mark(id) {
        if (id === marked) { return; }
        marked = id;
        each(links, function (link) { link.removeAttribute('aria-current'); link.classList.remove('is-within'); });
        each(links, function (link) {
            if (link.getAttribute('href') !== '#' + id) { return; }
            link.setAttribute('aria-current', 'true');
            var parent = link.closest('ul').closest('li');
            if (parent) { parent.firstElementChild.classList.add('is-within'); link = parent.firstElementChild; }
            // On a narrow screen the list is a row that scrolls sideways.
            if (bar.scrollWidth > bar.clientWidth) { bar.scrollLeft = link.offsetLeft - (bar.clientWidth - link.offsetWidth) / 2; }
        });
    }

    function follow() {
        var line = window.innerHeight * .3, atEnd = window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 4;
        var current = '', wanted = false;
        each(links, function (link) {
            var id = link.getAttribute('href').slice(1), section = byId(id);
            if (!section || !section.offsetParent) { return; }
            if (id === chosen) { wanted = true; }
            if (!current || atEnd || section.getBoundingClientRect().top <= line) { current = id; }
        });
        mark(wanted ? chosen : current);
    }

    if (links.length) {
        // A clicked entry stays marked until the reader scrolls: the last,
        // short sections cannot reach the top of the window.
        each(links, function (link) { link.addEventListener('click', function () { chosen = link.getAttribute('href').slice(1); follow(); }); });
        each(['wheel', 'touchmove', 'keydown', 'pointerdown'], function (name) {
            window.addEventListener(name, function () { chosen = ''; }, { passive: true });
        });
        window.addEventListener('scroll', follow, { passive: true });
        window.addEventListener('resize', follow);
        follow();
    }

    /* ---- Filter of the .env keys ---- */

    var filter = byId('envFilter');
    if (filter) {
        filter.addEventListener('input', function () {
            var words = filter.value.toLowerCase().split(/\s+/).filter(Boolean), found = 0;
            each(document.querySelectorAll('[data-env-group]'), function (group) {
                var shown = 0;
                each(group.querySelectorAll('[data-env-key]'), function (row) {
                    var haystack = (row.getAttribute('data-env-key') + ' ' + row.querySelector('.form-control').value).toLowerCase();
                    var match = words.every(function (word) { return haystack.indexOf(word) !== -1; });
                    row.hidden = !match;
                    if (match) { shown++; }
                });
                // The form for new keys has no rows and goes with an empty filter.
                group.hidden = group.hasAttribute('data-env-new') ? words.length > 0 : shown === 0;
                found += shown;
                each(links, function (link) { if (link.getAttribute('href') === '#' + group.id) { link.parentNode.hidden = group.hidden; } });
            });
            byId('envFilterEmpty').hidden = found > 0;
            follow();
        });
    }

    each(document.querySelectorAll('[data-env-delete]'), function (box) {
        function show() { box.closest('[data-env-key]').classList.toggle('is-deleted', box.checked); }
        box.addEventListener('change', show);
        show();
    });

    var addRow = byId('envAddRow'), rowTemplate = byId('envNewRow');
    if (addRow && rowTemplate) {
        var removable = function (row) {
            row.querySelector('button').addEventListener('click', function () { row.remove(); addRow.focus(); });
        };
        // A refused save comes back with its new rows.
        each(byId('new-entries').children, removable);
        addRow.addEventListener('click', function () {
            var row = rowTemplate.content.firstElementChild.cloneNode(true);
            removable(row);
            byId('new-entries').appendChild(row);
            row.querySelector('input[name="new_key"]').focus();
        });
    }

    var apiKey = document.querySelector('input[name="API_KEY"]');
    if (apiKey) {
        var hint = document.createElement('div');
        hint.id = 'api-key-hint';
        apiKey.parentNode.appendChild(hint);
        apiKey.setAttribute('aria-describedby', hint.id);
        var checkKey = function () {
            var value = apiKey.value.trim(), valid = /^[A-Z0-9]{32}$/.test(value);
            hint.className = 'form-text ' + (valid ? 'text-success' : 'text-danger');
            hint.textContent = !value ? '' : valid ? text.apiKeyValid : text.apiKeyInvalid;
            apiKey.classList.toggle('is-invalid', value !== '' && !valid);
        };
        apiKey.addEventListener('input', checkKey);
        checkKey();
    }

    /* ---- Fields of the general settings ---- */

    // A tag input counts for itself (main.js), it has no maxlength.
    each(document.querySelectorAll('[data-character-count]'), function (counter) {
        var input = byId(counter.getAttribute('data-character-count'));
        if (!input || !(input.maxLength > 0)) { return; }
        function update() { counter.textContent = Array.from(input.value).length + ' / ' + input.maxLength; }
        input.addEventListener('input', update);
        update();
    });

    var color = byId('primary_color'), picker = byId('primary_color_picker');
    if (color && picker) {
        picker.addEventListener('input', function () { color.value = picker.value; });
        color.addEventListener('input', function () { if (/^#[0-9a-f]{6}$/i.test(color.value)) { picker.value = color.value; } });
    }

    var layouts = document.querySelectorAll('input[name="category_menu_layout"]');
    each(layouts, function (input) {
        input.addEventListener('change', function () {
            each(layouts, function (other) { other.closest('[data-layout-preview]').classList.toggle('is-selected', other.checked); });
        });
    });

    var homepage = byId('homepage_module');
    if (homepage) {
        homepage.addEventListener('change', function () {
            each(document.querySelectorAll('[data-homepage]'), function (note) { note.hidden = note.getAttribute('data-homepage') !== homepage.value; });
        });
    }

    var keyField = byId('mcpApiKeyField'), keyToggle = byId('mcpApiKeyToggle');
    if (keyField && keyToggle) {
        keyToggle.addEventListener('click', function () {
            var show = keyToggle.getAttribute('aria-pressed') !== 'true';
            keyToggle.setAttribute('aria-pressed', String(show));
            keyField.value = keyField.getAttribute(show ? 'data-real' : 'data-masked');
            keyToggle.textContent = show ? text.hide : text.reveal;
        });
    }

    each(document.querySelectorAll('[data-select-all]'), function (field) {
        field.addEventListener('click', function () { field.select(); });
    });

    /* ---- Restart ---- */

    var overlay = byId('restartOverlay'), status = byId('restartStatus');
    var restartButton = byId('restartBtn'), updateButton = byId('updateBtn'), updateError = byId('updateError');

    function cover(title, message) {
        byId('restartOverlayTitle').textContent = title;
        byId('restartOverlayText').textContent = message;
        status.textContent = '';
        overlay.style.display = 'flex';
    }

    function waitForServer(attempt, message) {
        if (attempt >= 30) { status.textContent = text.tooSlow; return; }
        fetch('/admin', { method: 'HEAD', cache: 'no-store' }).then(function (response) {
            if (!response.ok) { throw new Error('starting'); }
            status.textContent = text.ready;
            window.adminMarkSaved();
            location.href = text.page + '?flash=' + encodeURIComponent(message);
        }).catch(function () {
            status.textContent = text.waiting + ' (' + (attempt + 1) + ')';
            setTimeout(function () { waitForServer(attempt + 1, message); }, 2000);
        });
    }

    function restart() {
        cover(text.restartTitle, text.restartText);
        // The server may close the connection before it answers.
        fetch('/admin/restart', {
            method: 'POST',
            headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
            body: 'return=' + encodeURIComponent(text.page)
        }).catch(function () { /* see above */ });
        setTimeout(function () {
            status.textContent = text.restarting;
            waitForServer(0, text.restarted);
        }, 2000);
    }

    if (restartButton) {
        restartButton.addEventListener('click', function () {
            var unsaved = document.querySelector('form.is-dirty');
            window.adminConfirm(unsaved ? text.confirmRestartUnsaved : text.confirmRestart, { danger: !!unsaved, ok: text.restartOk }).then(function (yes) {
                if (!yes) { return; }
                restartButton.disabled = true;
                restart();
            });
        });
    }

    // The general settings are saved in the background, then the application
    // restarts. When saving fails, an ordinary submission shows the reason.
    var general = byId('general-settings-form');
    if (general) {
        general.addEventListener('submit', function (event) {
            event.preventDefault();
            var body = new URLSearchParams(new FormData(general));
            fetch(general.action, { method: 'POST', headers: { 'Accept': 'application/json' }, body: body }).then(function (response) {
                return response.json().then(function () { if (!response.ok) { throw new Error('save'); } });
            }).then(restart).catch(function () {
                window.adminMarkSaved();
                general.submit();
            });
        });
    }

    /* ---- Self-update ---- */

    function updateFailed(message) {
        overlay.style.display = 'none';
        updateButton.disabled = false;
        updateError.lastElementChild.textContent = message || text.updateFailed;
        updateError.classList.remove('d-none');
        updateError.scrollIntoView({ block: 'center' });
    }

    function updateRestarts() {
        status.textContent = text.updateRestarting;
        setTimeout(function () { waitForServer(0, text.updated); }, 1000);
    }

    function pollUpdate() {
        fetch('/admin/update/status', { cache: 'no-store' }).then(function (response) {
            if (!response.ok) { throw new Error('restarting'); }
            return response.json();
        }).then(function (data) {
            if (data.error && !data.in_progress) { updateFailed(data.error); return; }
            if (data.step === 'restarting' && !data.in_progress) { updateRestarts(); return; }
            if (data.in_progress) { status.textContent = data.message || text.updateInstalling; }
            setTimeout(pollUpdate, 1500);
        }).catch(updateRestarts); // the updated server may stop before it answers
    }

    if (updateButton) {
        updateButton.addEventListener('click', function () {
            window.adminConfirm(text.confirmUpdate, { ok: text.updateOk }).then(function (yes) {
                if (!yes) { return; }
                updateError.classList.add('d-none');
                updateButton.disabled = true;
                cover(text.updateTitle, text.updateText);
                status.textContent = text.updateChecking;
                fetch('/admin/update', { method: 'POST' }).then(function (response) {
                    return response.json().catch(function () { return {}; }).then(function (data) {
                        if (!response.ok) { throw new Error(data.error || text.updateFailed); }
                        setTimeout(pollUpdate, 1200);
                    });
                }).catch(function (error) { updateFailed(error.message); });
            });
        });
    }
}());
