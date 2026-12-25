/**
 * page-blocks.js — Block shortcode helpers for the custom-page markdown editor.
 *
 * Expects in the DOM:
 *   - textarea#content                                 — the markdown editor
 *   - #page-block-modal                                — Bootstrap modal container
 *   - window.pageBlocksConfig = {
 *         bannerSlots: [{id, label}, ...],
 *         categories:  [{name, slug}, ...],
 *         i18n: { ... }
 *     }
 *
 * Each `pageBlockInsert(kind)` call either inserts a snippet at the cursor
 * immediately, or opens a picker modal that builds the snippet from a choice.
 */

(function () {
    var TEXTAREA_ID = 'content';

    function tx() { return document.getElementById(TEXTAREA_ID); }
    function cfg() { return window.pageBlocksConfig || {}; }
    function t(key, fallback) { return (cfg().i18n && cfg().i18n[key]) || fallback || key; }

    function insertSnippet(snippet) {
        var ta = tx();
        if (!ta) return;
        var start = ta.selectionStart;
        var end = ta.selectionEnd;
        var s = '\n' + snippet + '\n';
        ta.value = ta.value.substring(0, start) + s + ta.value.substring(end);
        ta.focus();
        ta.selectionStart = ta.selectionEnd = start + s.length;
        ta.dispatchEvent(new Event('input', { bubbles: true }));
    }

    function escAttr(s) {
        return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;')
            .replace(/</g, '&lt;').replace(/>/g, '&gt;');
    }

    // ─── Modal plumbing ──────────────────────────────────────────────────────
    function getModalEl() { return document.getElementById('page-block-modal'); }

    function openModal(title, bodyHTML, onShow) {
        var modalEl = getModalEl();
        if (!modalEl) return;
        modalEl.querySelector('.modal-title').textContent = title;
        modalEl.querySelector('.modal-body').innerHTML = bodyHTML;
        var modal = bootstrap.Modal.getOrCreateInstance(modalEl);
        modalEl.addEventListener('shown.bs.modal', function () {
            var first = modalEl.querySelector('.modal-body input, .modal-body select');
            if (first) { first.focus(); }
        }, { once: true });
        modal.show();
        if (typeof onShow === 'function') onShow(modalEl, modal);
    }

    function closeModal() {
        var modalEl = getModalEl();
        if (!modalEl) return;
        var modal = bootstrap.Modal.getInstance(modalEl);
        if (modal) modal.hide();
    }

    // ─── Article picker (single-select via search) ───────────────────────────
    function openArticlePicker() {
        var body =
            '<input type="search" id="pb-article-q" class="form-control mb-3"' +
            ' placeholder="' + escAttr(t('search_articles', 'Cikk keresése (legalább 2 karakter)…')) + '"' +
            ' aria-label="' + escAttr(t('search_articles', 'Cikk keresése (legalább 2 karakter)…')) + '" autocomplete="off">' +
            '<div id="pb-article-results" class="list-group small"></div>';

        openModal(t('block_article', 'Cikk kártya'), body, function (modalEl) {
            var q = modalEl.querySelector('#pb-article-q');
            var results = modalEl.querySelector('#pb-article-results');
            var lastQ = '';
            var timer = null;

            function search() {
                var v = q.value.trim();
                if (v === lastQ) return;
                lastQ = v;
                if (v.length < 2) {
                    results.innerHTML = '';
                    return;
                }
                fetch('/api/search/preview?scope=articles&q=' + encodeURIComponent(v))
                    .then(function (r) { return r.json(); })
                    .then(function (data) {
                        var items = [];
                        (data.sections || []).forEach(function (sec) {
                            if (sec.scope === 'articles') items = sec.items || [];
                        });
                        if (items.length === 0) {
                            results.innerHTML = '<div class="list-group-item text-muted">' +
                                escAttr(t('no_results', 'Nincs találat')) + '</div>';
                            return;
                        }
                        results.innerHTML = items.map(function (it) {
                            // URL format: /article/<slug>
                            var slug = (it.url || '').split('/article/')[1] || '';
                            return '<button type="button" class="list-group-item list-group-item-action"' +
                                ' data-slug="' + escAttr(slug) + '">' +
                                '<div class="fw-semibold">' + escAttr(it.title) + '</div>' +
                                '<div class="text-muted small">' + escAttr(it.summary || '') + '</div>' +
                                '</button>';
                        }).join('');
                    })
                    .catch(function () {
                        results.innerHTML = '<div class="list-group-item text-danger">' +
                            escAttr(t('search_error', 'Hálózati hiba')) + '</div>';
                    });
            }

            q.addEventListener('input', function () {
                clearTimeout(timer);
                timer = setTimeout(search, 250);
            });
            results.addEventListener('click', function (e) {
                var btn = e.target.closest('[data-slug]');
                if (!btn) return;
                var slug = btn.getAttribute('data-slug');
                if (!slug) return;
                insertSnippet('```article\n' + slug + '\n```');
                closeModal();
            });
        });
    }

    // ─── Small forms: one or two fields, then insert ─────────────────────────
    // fields: [{name, label, hint, value, type, options, min, max}]. build(values)
    // returns {snippet} to insert, or {error} to show with the dialog kept open.
    function openForm(title, fields, build) {
        var body = '<form>' + fields.map(function (field) {
            var id = 'pb-' + field.name;
            var control = field.options
                ? '<select class="form-select" id="' + id + '" required>' + field.options.map(function (option) {
                    return '<option value="' + escAttr(option.value) + '">' + escAttr(option.label) + '</option>';
                }).join('') + '</select>'
                : '<input class="form-control" id="' + id + '" type="' + (field.type || 'text') + '" value="' + escAttr(field.value || '') + '" autocomplete="off" required' +
                    (field.min ? ' min="' + field.min + '" max="' + field.max + '"' : '') + '>';
            return '<div class="mb-3"><label class="form-label" for="' + id + '">' + escAttr(field.label) + '</label>' + control +
                (field.hint ? '<div class="form-text">' + escAttr(field.hint) + '</div>' : '') + '</div>';
        }).join('') +
            '<p class="text-danger d-none" role="alert"></p>' +
            '<button type="submit" class="btn btn-primary">' + escAttr(t('insert_selected', 'Beszúrás')) + '</button></form>';

        openModal(title, body, function (modalEl) {
            var form = modalEl.querySelector('form');
            var error = form.querySelector('[role="alert"]');
            form.addEventListener('submit', function (event) {
                event.preventDefault();
                var values = {};
                fields.forEach(function (field) { values[field.name] = form.querySelector('#pb-' + field.name).value.trim(); });
                var result = build(values);
                if (!result.snippet) {
                    error.textContent = result.error || '';
                    error.classList.toggle('d-none', !result.error);
                    form.querySelector('input, select').focus();
                    return;
                }
                insertSnippet(result.snippet);
                closeModal();
            });
        });
    }

    function openBannerPicker() {
        var slots = cfg().bannerSlots || [];
        var field = { name: 'slot', label: t('banner_slot', 'Bannerhely'), value: 'article-horizontal' };
        if (slots.length) {
            field.options = slots.map(function (slot) { return { value: slot.id, label: slot.label || slot.id }; });
        }
        openForm(t('block_banner', 'Banner'), [field], function (values) {
            return values.slot ? { snippet: '```banner\n' + values.slot + '\n```' } : {};
        });
    }

    function openArticlesAutoPicker() {
        var categories = (cfg().categories || []).map(function (category) {
            return { value: category.slug || category.name, label: category.name };
        });
        openForm(t('block_articles', 'Cikklista'), [
            { name: 'category', label: t('field_category', 'Kategória'), options: categories.length ? categories : [{ value: '', label: t('no_categories', 'Nincsenek kategóriák') }] },
            { name: 'limit', label: t('field_limit', 'Megjelenítendő cikkek száma'), type: 'number', value: '5', min: 1, max: 20 }
        ], function (values) {
            if (!values.category) { return {}; }
            return { snippet: '```articles\ncategory=' + values.category + ' limit=' + (parseInt(values.limit, 10) || 5) + '\n```' };
        });
    }

    function insertYouTube() {
        openForm(t('block_youtube', 'YouTube'), [
            { name: 'video', label: t('youtube_label', 'A videó címe vagy azonosítója') }
        ], function (values) {
            // The id follows v=, youtu.be/, embed/ or shorts/; else the whole text is the id.
            var match = values.video.match(/(?:[?&]v=|youtu\.be\/|embed\/|shorts\/|live\/)([A-Za-z0-9_-]{11})/) || values.video.match(/^([A-Za-z0-9_-]{11})$/);
            return match ? { snippet: '```youtube\n' + match[1] + '\n```' } : { error: t('youtube_invalid') };
        });
    }

    function insertMap() {
        openForm(t('block_map', 'Térkép'), [
            { name: 'place', label: t('map_label', 'Hely'), hint: t('map_hint', ''), value: '47.4979,19.0402,14' }
        ], function (values) {
            if (/^address:/i.test(values.place)) { return { snippet: '```map\n' + values.place + '\n```' }; }
            var parts = values.place.split(',').map(function (part) { return part.trim(); });
            if (parts.length < 2 || isNaN(parseFloat(parts[0])) || isNaN(parseFloat(parts[1]))) { return { error: t('map_invalid') }; }
            return { snippet: '```map\n' + parts.join(',') + '\n```' };
        });
    }

    function insertButton() {
        openForm(t('block_button', 'Gomb'), [
            { name: 'text', label: t('button_text', 'Felirat') },
            { name: 'url', label: t('button_url', 'Hova vezet'), hint: t('button_url_hint', ''), value: '/' }
        ], function (values) {
            return values.text && values.url ? { snippet: '```button\n' + values.text + ' | ' + values.url + '\n```' } : {};
        });
    }

    // ─── Dispatch ─────────────────────────────────────────────────────────────
    window.pageBlockInsert = function (kind) {
        switch (kind) {
            case 'article':  return openArticlePicker();
            case 'articles': return openArticlesAutoPicker();
            case 'gallery':  return window.openGalleryPicker && window.openGalleryPicker(tx());
            case 'banner':   return openBannerPicker();
            case 'youtube':  return insertYouTube();
            case 'map':      return insertMap();
            case 'button':   return insertButton();
            case 'poll':     return window.openPollPicker && window.openPollPicker();
            default:         return;
        }
    };
})();
