/*
 * The article and page editors of the admin: Markdown preview, character
 * counters, image field (library, upload, import, size check), AI disclosure
 * and the publish switch. Texts come from window.adminEditorConfig.
 */
(function () {
    'use strict';

    var config = window.adminEditorConfig || {};
    var texts = config.texts || {};

    function each(selector, fn, root) { Array.prototype.forEach.call((root || document).querySelectorAll(selector), fn); }
    function byId(id) { return document.getElementById(id); }
    function secure(url) { return !url || /^(https?:\/\/|\/)/.test(url) ? url : 'https://' + url; }
    function element(tag, className, text) {
        var node = document.createElement(tag);
        if (className) { node.className = className; }
        if (text) { node.textContent = text; }
        return node;
    }

    /* ---- Markdown preview ---- */

    each('[data-md-preview]', function (button) {
        var source = byId(button.getAttribute('data-md-preview'));
        var preview = source.closest('.md-editor-wrap').querySelector('.md-preview');
        var tools = source.closest('.md-editor-wrap').previousElementSibling.querySelectorAll('button:not([data-md-preview])');
        var label = button.querySelector('span');
        var icon = button.querySelector('.bi');
        var previewText = label.textContent;

        function show(on) {
            if (on) {
                preview.style.minHeight = source.offsetHeight + 'px';
                preview.classList.add('article-content');
                window.renderMarkdownPreview(preview, source.value);
            }
            preview.classList.toggle('d-none', !on);
            source.classList.toggle('d-none', on);
            button.setAttribute('aria-pressed', String(on));
            label.textContent = on ? button.getAttribute('data-label-edit') : previewText;
            icon.className = on ? 'bi bi-pencil' : 'bi bi-eye';
            Array.prototype.forEach.call(tools, function (tool) { tool.disabled = on; });
        }

        button.addEventListener('click', function () {
            var on = preview.classList.contains('d-none');
            show(on);
            if (!on) { source.focus(); }
        });
        // The browser cannot point at a required field that is hidden.
        source.addEventListener('invalid', function () { show(false); });
    });

    /* ---- Character counters ---- */

    each('[data-character-count]', function (counter) {
        var field = byId(counter.getAttribute('data-character-count'));
        if (!field) { return; }
        function update() { counter.textContent = Array.from(field.value).length + ' / ' + field.maxLength; }
        field.addEventListener('input', update);
        update();
    });

    /* ---- Image field ---- */

    function openPicker(modalElement, articleID, choose) {
        var modal = window.bootstrap.Modal.getOrCreateInstance(modalElement);
        var grid = modalElement.querySelector('[data-media-grid]');

        function message(text) { grid.replaceChildren(element('p', 'text-muted mb-0', text)); }

        function section(items, title) {
            if (!items.length) { return; }
            if (title) { grid.appendChild(element('h3', 'admin-media-title', title)); }
            var list = element('div', 'admin-media-grid');
            items.forEach(function (item) {
                var url = secure(item.url);
                var button = element('button', 'admin-media-choice');
                var image = element('img');
                button.type = 'button';
                image.src = url;
                image.alt = '';
                image.loading = 'lazy';
                button.appendChild(image);
                button.appendChild(element('span', '', item.title || item.filename || url));
                button.addEventListener('click', function () { choose(url); modal.hide(); });
                list.appendChild(button);
            });
            grid.appendChild(list);
        }

        message(texts.loading);
        modal.show();
        fetch('/admin/media/picker' + (articleID ? '?article_id=' + encodeURIComponent(articleID) : ''))
            .then(function (response) { return response.json(); })
            .then(function (data) {
                var own = (data && data.article) || [];
                var all = (data && data.all) || [];
                if (!own.length && !all.length) { message(texts.pickEmpty); return; }
                grid.replaceChildren();
                section(own, texts.sectionArticle);
                section(all, own.length ? texts.sectionAll : '');
            })
            .catch(function () { message(texts.pickError); });
    }

    each('[data-image-field]', function (root) {
        var input = root.querySelector('[data-image-input]');
        var preview = root.querySelector('[data-image-preview]');
        var status = root.querySelector('[data-image-status]');
        var warning = root.querySelector('[data-image-warning]');
        var pick = root.querySelector('[data-image-pick]');
        var upload = root.querySelector('[data-image-upload]');
        var file = root.querySelector('[data-image-file]');
        var importButton = root.querySelector('[data-image-import]');
        var articleID = root.getAttribute('data-article-id') || '';
        var minWidth = Number(root.getAttribute('data-min-width')) || 0;
        var shown = null;

        function say(text, tone) {
            status.textContent = text || '';
            status.className = 'form-text' + (tone ? ' text-' + tone : '');
        }

        function offerImport() {
            var url = input.value.trim();
            if (importButton) {
                importButton.hidden = !/^(https?:)?\/\//.test(url) || !!(config.s3BaseURL && url.indexOf(config.s3BaseURL) === 0);
            }
        }

        function refresh() {
            var url = input.value.trim();
            offerImport();
            if (url === shown) { return; }
            shown = url;
            if (warning) { warning.textContent = ''; }
            preview.hidden = true;
            if (url) { preview.src = secure(url); } else { preview.removeAttribute('src'); }
        }

        function set(url) {
            input.value = secure(url);
            input.dispatchEvent(new Event('input', { bubbles: true }));
            refresh();
        }

        preview.addEventListener('load', function () {
            preview.hidden = false;
            if (warning) { warning.textContent = minWidth && preview.naturalWidth < minWidth ? texts.imageNarrow : ''; }
        });
        preview.addEventListener('error', function () {
            preview.hidden = true;
            if (warning && shown) { warning.textContent = texts.imageUnreadable; }
        });
        input.addEventListener('input', function () { say(''); offerImport(); });
        input.addEventListener('change', refresh);
        refresh();

        if (pick) {
            pick.addEventListener('click', function () { openPicker(byId(root.getAttribute('data-picker')), articleID, set); });
        }
        if (upload) {
            upload.addEventListener('click', function () { file.click(); });
            file.addEventListener('change', function () {
                if (!file.files || !file.files[0]) { return; }
                var body = new FormData();
                body.append('image', file.files[0]);
                if (root.getAttribute('data-media-category')) { body.append('category', root.getAttribute('data-media-category')); }
                file.value = '';
                upload.disabled = true;
                say(texts.uploading);
                fetch('/admin/media/upload?json=1', { method: 'POST', body: body })
                    .then(function (response) { return response.json(); })
                    .then(function (data) {
                        if (!data.url) { say(texts.uploadError + (data.error ? ': ' + data.error : ''), 'danger'); return; }
                        set(data.url);
                        say(data.existing ? texts.alreadyExists : texts.uploadDone, data.existing ? '' : 'success');
                    })
                    .catch(function () { say(texts.uploadError, 'danger'); })
                    .then(function () { upload.disabled = false; });
            });
        }
        if (importButton) {
            importButton.addEventListener('click', function () {
                importButton.disabled = true;
                say(texts.importing);
                fetch('/admin/media/import-url', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({ url: input.value.trim(), article_id: articleID })
                })
                    .then(function (response) { return response.json(); })
                    .then(function (data) {
                        if (!data.url) { say(texts.importError, 'danger'); return; }
                        set(data.url);
                        say(data.existing ? texts.alreadyExists : texts.importDone, data.existing ? '' : 'success');
                    })
                    .catch(function () { say(texts.importError, 'danger'); })
                    .then(function () { importButton.disabled = false; });
            });
        }
    });

    /* ---- AI disclosure ---- */

    function bindDisclosure(name) {
        var group = byId(name + '_group');
        var error = byId(name + '_error');
        if (!group) { return; }
        function mark(on) {
            group.classList.toggle('is-invalid', on);
            error.classList.toggle('d-none', !on);
        }
        each('input', function (choice) {
            choice.addEventListener('invalid', function () { mark(true); });
            choice.addEventListener('change', function () { mark(false); });
        }, group);
    }
    bindDisclosure('ai_content_disclosure');
    bindDisclosure('ai_image_disclosure');

    var cover = byId('image_url');
    if (cover && byId('ai_image_disclosure_group')) {
        var refreshImageDisclosure = function () {
            var hasImage = cover.value.trim() !== '';
            var required = !!config.aiDisclosureRequired && hasImage;
            each('input[name="ai_image_disclosure"]', function (choice, index) {
                choice.required = required && index === 0;
                if (!hasImage) { choice.checked = false; }
            });
            byId('ai_image_required_mark').classList.toggle('d-none', !required);
        };
        cover.addEventListener('input', refreshImageDisclosure);
        refreshImageDisclosure();
    }

    /* ---- Publishing: the time counts only for an article that is published ---- */

    var published = byId('published');
    var publishAt = byId('publish_at');
    if (published && publishAt && publishAt.hasAttribute('data-needs-published')) {
        var refreshPublishAt = function () { publishAt.disabled = !published.checked; };
        published.addEventListener('change', refreshPublishAt);
        refreshPublishAt();
    }

    /* ---- Readership bars ---- */

    each('[data-readers]', function (table) {
        var bars = table.querySelectorAll('[data-readers-count]');
        var top = Array.prototype.reduce.call(bars, function (max, bar) { return Math.max(max, Number(bar.getAttribute('data-readers-count'))); }, 1);
        Array.prototype.forEach.call(bars, function (bar) { bar.style.width = (Number(bar.getAttribute('data-readers-count')) / top * 100) + '%'; });
    });
}());
