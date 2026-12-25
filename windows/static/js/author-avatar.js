/* Profile picture of an author: pick from the media library, upload or remove
 * (templates/admin/author_form.html). Texts come from the dialog's data attributes. */
(function () {
    'use strict';

    function byId(id) { return document.getElementById(id); }
    var dialog = byId('avatarPickerModal');
    if (!dialog) { return; }
    var text = dialog.dataset, grid = byId('avatar_picker_grid'), field = byId('author_avatar_url');
    var file = byId('avatar_file_input'), status = byId('avatar_upload_status'), remove = byId('avatar_remove_btn');

    function absolute(url) { return !url || /^(https?:\/\/|\/)/.test(url) ? url : 'https://' + url; }

    function say(message, failed) {
        status.textContent = message;
        status.classList.toggle('text-danger', !!failed);
        status.classList.toggle('text-success', !failed);
    }

    function show(url) {
        field.value = url;
        if (url) { byId('avatar_preview_img').src = url; }
        byId('avatar_preview_wrap').hidden = !url;
        remove.classList.toggle('d-none', !url);
    }

    function note(message) {
        var box = document.createElement('p');
        box.className = 'col-12 text-center text-muted py-4 mb-0';
        box.textContent = message;
        grid.replaceChildren(box);
    }

    function choice(item) {
        var cell = document.createElement('div'), button = document.createElement('button');
        var image = document.createElement('img'), label = document.createElement('span');
        cell.className = 'col-6 col-sm-4 col-md-3 col-lg-2';
        button.type = 'button';
        button.className = 'card h-100 w-100 text-start gallery-media-choice';
        image.src = absolute(item.url);
        image.alt = '';
        image.loading = 'lazy';
        label.className = 'd-block w-100 p-2 small text-truncate';
        label.textContent = label.title = item.title || item.filename || '';
        button.append(image, label);
        button.addEventListener('click', function () {
            show(absolute(item.url));
            say('');
            bootstrap.Modal.getOrCreateInstance(dialog).hide();
        });
        cell.append(button);
        return cell;
    }

    byId('avatar_pick_btn').addEventListener('click', function () {
        bootstrap.Modal.getOrCreateInstance(dialog).show();
        note(text.loading);
        fetch('/admin/media/picker?category=avatar')
            .then(function (response) { if (!response.ok) { throw new Error(); } return response.json(); })
            .then(function (data) {
                var items = (data && data.all) || [];
                if (!items.length) { note(text.empty); return; }
                grid.replaceChildren.apply(grid, items.map(choice));
            })
            .catch(function () { note(text.error); });
    });

    byId('avatar_upload_btn').addEventListener('click', function () { file.click(); });
    file.addEventListener('change', function () {
        if (!file.files || !file.files[0]) { return; }
        var form = new FormData();
        form.append('image', file.files[0]);
        form.append('category', 'avatar');
        file.value = '';
        say(text.uploading);
        fetch('/admin/media/upload?json=1', { method: 'POST', body: form })
            .then(function (response) { return response.json(); })
            .then(function (data) {
                if (data.error) { throw new Error(); }
                show(absolute(data.url));
                say(text.uploadDone);
            })
            .catch(function () { say(text.uploadError, true); });
    });

    remove.addEventListener('click', function () { show(''); say(''); byId('avatar_pick_btn').focus(); });
}());
