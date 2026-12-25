/* Media library (templates/admin/media.html, media_detail.html): copying the
 * address of a picture, readable file sizes, version history. */
(function () {
    'use strict';

    var locale = document.documentElement.lang === 'hu' ? 'hu-HU' : 'en-GB';

    function size(bytes) {
        var units = ['B', 'KB', 'MB', 'GB'], unit = 0;
        while (bytes >= 1024 && unit < units.length - 1) { bytes /= 1024; unit += 1; }
        return new Intl.NumberFormat(locale, { maximumFractionDigits: bytes < 10 && unit ? 1 : 0 }).format(bytes) + ' ' + units[unit];
    }

    Array.prototype.forEach.call(document.querySelectorAll('[data-bytes]'), function (element) {
        element.textContent = size(Number(element.dataset.bytes) || 0);
    });

    /* ---- Copy buttons ---- */

    var status = document.querySelector('[data-copy-status]');

    document.addEventListener('click', function (event) {
        var button = event.target.closest('[data-copy]');
        if (!button) { return; }
        // The address as seen from other sites, also when it is stored as a path.
        var url = new URL(button.dataset.copy, location.href).href;
        var copied = navigator.clipboard ? navigator.clipboard.writeText(url) : Promise.reject();
        copied.then(function () {
            var icon = button.querySelector('i');
            icon.className = 'bi bi-check-lg text-success';
            status.className = status.classList.contains('visually-hidden') ? 'visually-hidden' : 'small mt-2 text-success';
            status.textContent = button.dataset.copied;
            window.setTimeout(function () { icon.className = 'bi bi-clipboard'; status.textContent = ''; }, 2000);
        }).catch(function () {
            if (!button.dataset.copyError) { window.prompt(button.title, url); return; }
            status.className = 'small mt-2 text-danger';
            status.textContent = button.dataset.copyError;
        });
    });

    /* ---- Version history ---- */

    var box = document.getElementById('versions_container');
    if (!box) { return; }
    var text = box.dataset, base = '/admin/media/' + encodeURIComponent(text.item);

    function node(tag, className, content) {
        var element = document.createElement(tag);
        if (className) { element.className = className; }
        if (content !== undefined) { element.textContent = content; }
        return element;
    }

    function note(message) { box.replaceChildren(node('p', 'card-body text-muted mb-0', message)); }

    function restore(version, button) {
        window.adminConfirm(text.restoreConfirm, { ok: text.restore }).then(function (yes) {
            if (!yes) { return; }
            button.disabled = true;
            fetch(base + '/restore', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ version_id: version })
            }).then(function (response) { return response.json(); }).then(function (data) {
                if (!data.url) { throw new Error(); }
                location.reload();
            }).catch(function () {
                var alert = box.querySelector('.alert') || node('div', 'alert alert-danger m-3');
                alert.setAttribute('role', 'alert');
                alert.textContent = text.restoreError;
                box.prepend(alert);
                button.disabled = false;
            });
        });
    }

    function row(version) {
        var line = node('tr'), date = node('td', '', new Date(version.last_modified).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' }));
        var id = node('td', 'd-none d-md-table-cell'), action = node('td', 'text-end');
        id.append(node('code', 'text-muted', version.version_id.substring(0, 16) + '…'));
        id.title = version.version_id;
        if (version.is_latest) {
            action.append(node('span', 'badge text-bg-success', text.current));
        } else {
            var button = node('button', 'btn btn-sm btn-outline-secondary', text.restore);
            button.type = 'button';
            button.addEventListener('click', function () { restore(version.version_id, button); });
            action.append(button);
        }
        line.append(date, node('td', 'text-end', size(version.size)), id, action);
        return line;
    }

    fetch(base + '/versions').then(function (response) {
        if (!response.ok) { throw new Error(); }
        return response.json();
    }).then(function (versions) {
        if (!versions || !versions.length) { note(text.none); return; }
        var frame = node('div', 'table-responsive'), table = node('table', 'table align-middle mb-0');
        var head = node('tr'), body = node('tbody'), last = node('th');
        last.append(node('span', 'visually-hidden', text.colActions));
        head.append(node('th', '', text.colDate), node('th', 'text-end', text.colSize), node('th', 'd-none d-md-table-cell', text.colId), last);
        body.append.apply(body, versions.map(row));
        table.append(node('thead'), body);
        table.firstChild.append(head);
        frame.append(table);
        box.replaceChildren(frame);
    }).catch(function () { note(text.error); });
}());
