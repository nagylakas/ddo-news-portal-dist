/* Polls in the admin (templates/admin/polls.html, poll_form.html): copying the
 * embed code, editing the answers, live preview. */
(function () {
    'use strict';

    /* ---- Embed code ---- */

    document.addEventListener('click', function (event) {
        var button = event.target.closest('[data-poll-copy]');
        if (!button) { return; }
        var code = '```poll\n' + button.dataset.pollCopy + '\n```', status = document.getElementById('poll-copy-status');
        var field = document.getElementById('poll-code'), icon = button.querySelector('i'), before = icon.className;
        (navigator.clipboard ? navigator.clipboard.writeText(code) : Promise.reject()).then(function () {
            status.textContent = status.dataset.copied;
            if (before.indexOf('bi-check-lg') === -1) {
                icon.className = 'bi bi-check-lg text-success';
                window.setTimeout(function () { icon.className = before; status.textContent = ''; }, 2000);
            }
        }).catch(function () {
            if (field) { field.select(); status.textContent = status.dataset.error; } else { window.prompt(button.title, code); }
        });
    });

    /* ---- Form ---- */

    var form = document.getElementById('poll-form');
    if (!form) { return; }
    var box = document.getElementById('poll-options'), preview = document.getElementById('poll-preview');
    var add = document.getElementById('add-option'), blank = document.getElementById('poll-option-template');
    var limits = form.querySelectorAll('[data-poll-limit]');

    function rows() { return Array.prototype.slice.call(box.querySelectorAll('.input-group')); }

    function draw() {
        var multiple = form.elements.mode.value === 'multiple', all = rows();
        preview.querySelector('h3').textContent = form.elements.title.value || '…';
        preview.querySelector('p').textContent = form.elements.description.value;
        preview.querySelector('.poll-preview-options').replaceChildren.apply(preview.querySelector('.poll-preview-options'), all.filter(function (row) {
            return row.querySelector('input').value;
        }).map(function (row) {
            var line = document.createElement('label'), choice = document.createElement('input'), text = document.createElement('span');
            line.className = 'form-check';
            choice.className = 'form-check-input';
            choice.type = multiple ? 'checkbox' : 'radio';
            choice.disabled = true;
            text.textContent = row.querySelector('input').value;
            line.append(choice, text);
            return line;
        }));
        // How many answers may be ticked only matters when more than one may.
        // A hidden field must not take part in the check of the browser either.
        Array.prototype.forEach.call(limits, function (field) {
            field.hidden = !multiple;
            field.querySelector('input').disabled = !multiple;
        });
        if (!add) { return; }
        all.forEach(function (row, index) {
            row.querySelector('.option-up').disabled = index === 0;
            row.querySelector('.option-down').disabled = index === all.length - 1;
            row.querySelector('.remove-option').disabled = all.length <= 2;
        });
    }

    if (add) {
        add.addEventListener('click', function () {
            box.append(blank.content.firstElementChild.cloneNode(true));
            window.adminMarkChanged(form);
            draw();
            box.lastElementChild.querySelector('input').focus();
        });
    }

    box.addEventListener('click', function (event) {
        var button = event.target.closest('button'), row = event.target.closest('.input-group');
        if (!button || !row) { return; }
        var all = rows(), index = all.indexOf(row);
        // The neighbour moves instead of the pressed row, so its button keeps the focus.
        if (button.classList.contains('option-up') && index > 0) { row.after(all[index - 1]); }
        if (button.classList.contains('option-down') && index < all.length - 1) { row.before(all[index + 1]); }
        if (button.classList.contains('remove-option')) {
            row.remove();
            (all[index + 1] || all[index - 1]).querySelector('input').focus();
        }
        window.adminMarkChanged(form);
        draw();
        if (button.disabled && row.isConnected) { row.querySelector('button:not(:disabled)').focus(); }
    });
    form.addEventListener('input', draw);
    form.addEventListener('change', draw);
    draw();
}());
