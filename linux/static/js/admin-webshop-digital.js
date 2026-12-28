/* Upload of the files a digital product sells (templates/admin/webshop_digital.html).
   A file goes up in small parts, so neither the size nor the time limit of the web
   server in front of the portal applies to it. A failed part is sent again. */
(function () {
    'use strict';

    var RETRIES = 4;
    var form = document.querySelector('[data-digital-upload]');
    if (!form) { return; }
    var input = form.querySelector('input[type="file"]');
    var button = form.querySelector('button[type="submit"]');
    var status = form.querySelector('[data-upload-status]');
    var error = form.querySelector('[data-upload-error]');
    var partSize = parseInt(form.dataset.partSize, 10);
    var running = false;

    function wait(ms) {
        return new Promise(function (resolve) { window.setTimeout(resolve, ms); });
    }

    function sendPart(file, upload, offset) {
        var query = '?size=' + file.size + '&offset=' + offset + (upload ? '&upload=' + upload : '');
        return fetch(form.dataset.digitalUpload + query, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/octet-stream',
                'X-CSRF-Token': form.dataset.csrf,
                'X-File-Name': encodeURIComponent(file.name)
            },
            body: file.slice(offset, offset + partSize)
        }).then(function (response) {
            return response.json().catch(function () { return {}; }).then(function (reply) {
                if (response.ok && (reply.done || reply.upload)) { return reply; }
                var problem = new Error(reply.error || form.dataset.failed);
                problem.final = response.status >= 400 && response.status < 500 && !!reply.error;
                throw problem;
            });
        });
    }

    async function sendFile(file, progress) {
        var upload = '';
        var offset = 0;
        for (;;) {
            var reply = null;
            for (var attempt = 1; !reply; attempt++) {
                try {
                    reply = await sendPart(file, upload, offset);
                } catch (problem) {
                    if (problem.final || attempt > RETRIES) { throw problem; }
                    await wait(1000 * attempt);
                }
            }
            offset = Math.min(offset + partSize, file.size);
            progress(offset / file.size);
            if (reply.done) { return; }
            upload = reply.upload;
        }
    }

    function show(name, share) {
        var percent = Math.floor(share * 100);
        status.hidden = false;
        status.querySelector('[data-upload-name]').textContent = name;
        status.querySelector('[data-upload-percent]').textContent = percent + '%';
        status.querySelector('[data-upload-bar]').value = percent;
    }

    window.addEventListener('beforeunload', function (event) {
        if (running) { event.preventDefault(); event.returnValue = form.dataset.leave; }
    });

    button.disabled = false;
    form.addEventListener('submit', async function (event) {
        event.preventDefault();
        if (running || !input.files.length) { return; }
        running = true;
        button.disabled = input.disabled = true;
        error.hidden = true;
        try {
            for (var i = 0; i < input.files.length; i++) {
                var file = input.files[i];
                show(file.name, 0);
                await sendFile(file, show.bind(null, file.name));
            }
            running = false;
            window.location.assign(window.location.pathname);
        } catch (problem) {
            running = false;
            error.textContent = file.name + ': ' + (problem.message || form.dataset.failed);
            error.hidden = status.hidden = false;
            button.disabled = input.disabled = false;
        }
    });
})();
