/* Gallery editor (templates/admin/gallery_form.html): choose pictures from the
 * media library, order and remove them. Texts come from the dialog's data attributes. */
(function () {
    'use strict';

    var dialog = document.getElementById('galleryMediaPickerModal');
    if (!dialog) { return; }
    var text = dialog.dataset;
    var selected = document.getElementById('gallery-selected'), empty = document.getElementById('gallery-empty');
    var grid = document.getElementById('gallery-media-grid'), search = document.getElementById('gallery-media-search');
    var open = document.getElementById('gallery-media-picker'), blank = document.getElementById('gallery-item-template');
    var media = null;

    function items() { return Array.prototype.slice.call(selected.querySelectorAll('.gallery-editor-item')); }
    function find(id) { return items().filter(function (item) { return item.dataset.id === id; })[0]; }
    function name(picture) { return picture.title || picture.filename || text.image; }

    function refresh() {
        var all = items();
        empty.hidden = all.length > 0;
        all.forEach(function (item, index) {
            item.querySelector('[data-move="up"]').disabled = index === 0;
            item.querySelector('[data-move="down"]').disabled = index === all.length - 1;
            // Each button names the picture it acts on.
            Array.prototype.forEach.call(item.querySelectorAll('button'), function (button) {
                button.setAttribute('aria-label', button.title + ': ' + item.querySelector('.gallery-editor-title').textContent);
            });
        });
    }

    function add(picture) {
        var item = blank.content.firstElementChild.cloneNode(true), image = item.querySelector('img');
        item.dataset.id = item.querySelector('input').value = picture.id;
        image.src = picture.url;
        image.alt = picture.alt_text || picture.title || '';
        item.querySelector('.gallery-editor-title').textContent = name(picture);
        selected.insertBefore(item, empty);
        window.adminMarkChanged(selected);
        refresh();
    }

    function note(message) {
        var box = document.createElement('p');
        box.className = 'col-12 text-center text-muted py-4 mb-0';
        box.textContent = message;
        grid.replaceChildren(box);
    }

    function draw() {
        if (!media) { return; }
        var query = search.value.toLowerCase().trim();
        var visible = media.filter(function (picture) {
            return !query || ((picture.title || '') + '\n' + (picture.filename || '')).toLowerCase().indexOf(query) !== -1;
        });
        if (!visible.length) { note(media.length ? text.none : text.empty); return; }
        grid.replaceChildren.apply(grid, visible.map(function (picture) {
            var cell = document.createElement('div'), button = document.createElement('button');
            var image = document.createElement('img'), label = document.createElement('span');
            cell.className = 'col-6 col-sm-4 col-md-3 col-lg-2';
            button.type = 'button';
            button.className = 'card h-100 w-100 text-start gallery-media-choice';
            button.dataset.id = picture.id;
            image.src = picture.url;
            image.alt = '';
            image.loading = 'lazy';
            label.className = 'd-block w-100 p-2 small text-truncate';
            label.title = name(picture);
            button.append(image, label);
            mark(button, picture);
            cell.append(button);
            return cell;
        }));
    }

    // A picture that is already in the gallery stays visible but cannot be added twice.
    function mark(button, picture) {
        var used = !!find(picture.id), label = button.querySelector('span');
        button.classList.toggle('is-added', used);
        button.setAttribute('aria-disabled', String(used));
        label.textContent = used ? text.added : name(picture);
        if (used) {
            var icon = document.createElement('i');
            icon.className = 'bi bi-check-lg';
            icon.setAttribute('aria-hidden', 'true');
            label.prepend(icon, ' ');
        }
    }

    open.addEventListener('click', function () {
        bootstrap.Modal.getOrCreateInstance(dialog).show();
        if (media) { draw(); return; }
        note(text.loading);
        fetch('/admin/media/picker')
            .then(function (response) { if (!response.ok) { throw new Error(); } return response.json(); })
            .then(function (data) {
                media = (data.all || []).filter(function (picture) { return /^image\//.test(picture.mime_type || ''); });
                draw();
            })
            .catch(function () { note(text.error); });
    });
    search.addEventListener('input', draw);

    grid.addEventListener('click', function (event) {
        var button = event.target.closest('[data-id]');
        if (!button || find(button.dataset.id)) { return; }
        var picture = media.filter(function (candidate) { return candidate.id === button.dataset.id; })[0];
        add(picture);
        mark(button, picture);
    });

    selected.addEventListener('click', function (event) {
        var button = event.target.closest('button'), item = event.target.closest('.gallery-editor-item');
        if (!button || !item) { return; }
        var all = items(), index = all.indexOf(item);
        // The neighbour moves instead of the pressed item, so its button keeps the focus.
        if (button.dataset.move === 'up' && index > 0) { item.after(all[index - 1]); }
        if (button.dataset.move === 'down' && index < all.length - 1) { item.before(all[index + 1]); }
        if (button.dataset.remove !== undefined) {
            item.remove();
            var next = all[index + 1] || all[index - 1];
            (next ? next.querySelector('[data-remove]') : open).focus();
        }
        window.adminMarkChanged(selected);
        refresh();
        if (button.disabled) { button.parentNode.querySelector('[data-move]:not(:disabled)').focus(); }
    });
    refresh();
}());
