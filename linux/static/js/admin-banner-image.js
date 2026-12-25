/*
 * Banner form: preview of the banner image and, when the media library is
 * available, choosing or uploading one. The texts are data attributes of
 * #bannerPickerModal (templates/admin/banner_create.html).
 */
(function () {
    'use strict';

    var urlInput = document.getElementById('banner_image_url');
    var previewWrap = document.getElementById('banner_preview_wrap');
    var preview = document.getElementById('banner_preview_img');
    if (!urlInput || !preview) { return; }

    function absoluteURL(url) { return !url || /^(https?:\/\/|\/)/.test(url) ? url : 'https://' + url; }

    function showPreview() {
        var url = urlInput.value.trim();
        previewWrap.hidden = !url;
        if (url) { preview.src = absoluteURL(url); }
    }
    urlInput.addEventListener('change', showPreview);
    preview.addEventListener('error', function () { previewWrap.hidden = true; });
    preview.addEventListener('load', function () { previewWrap.hidden = false; });

    var modalElement = document.getElementById('bannerPickerModal');
    if (!modalElement) { return; }
    var texts = modalElement.dataset;
    var grid = document.getElementById('banner_picker_grid');
    var fileInput = document.getElementById('banner_file_input');
    var status = document.getElementById('banner_upload_status');

    function choose(url) {
        urlInput.value = absoluteURL(url);
        showPreview();
    }

    function message(text) {
        var column = document.createElement('p');
        column.className = 'col-12 text-center text-muted py-4 mb-0';
        column.textContent = text;
        grid.replaceChildren(column);
    }

    function tile(item) {
        var column = document.createElement('div'), button = document.createElement('button'), image = document.createElement('img'), label = document.createElement('span');
        var name = item.title || item.filename || '';
        column.className = 'col-6 col-sm-4 col-md-3 col-lg-2';
        button.type = 'button';
        button.className = 'card gallery-media-choice w-100 p-0 text-start';
        image.src = absoluteURL(item.url);
        image.alt = '';
        image.loading = 'lazy';
        label.className = 'd-block w-100 px-2 py-1 small text-truncate';
        label.textContent = label.title = name;
        button.append(image, label);
        button.addEventListener('click', function () {
            choose(item.url);
            bootstrap.Modal.getInstance(modalElement).hide();
        });
        column.append(button);
        return column;
    }

    document.getElementById('banner_pick_btn').addEventListener('click', function () {
        message('…');
        bootstrap.Modal.getOrCreateInstance(modalElement).show();
        fetch('/admin/media/picker?category=banner')
            .then(function (response) {
                if (!response.ok) { throw new Error(String(response.status)); }
                return response.json();
            })
            .then(function (data) {
                var items = (data && data.all) || [];
                if (items.length) { grid.replaceChildren.apply(grid, items.map(tile)); } else { message(texts.empty); }
            })
            .catch(function () { message(texts.loadError); });
    });

    document.getElementById('banner_upload_btn').addEventListener('click', function () { fileInput.click(); });
    fileInput.addEventListener('change', function () {
        if (!fileInput.files || !fileInput.files[0]) { return; }
        var body = new FormData();
        body.append('image', fileInput.files[0]);
        body.append('category', 'banner');
        fileInput.value = '';
        status.textContent = texts.uploading;
        fetch('/admin/media/upload?json=1', { method: 'POST', body: body })
            .then(function (response) { return response.json(); })
            .then(function (data) {
                if (data.error || !data.url) { throw new Error(data.error || 'upload'); }
                choose(data.url);
                status.textContent = texts.uploadDone;
            })
            .catch(function () { status.textContent = texts.uploadError; });
    });
}());
