// Copies a licence key on the customer's own pages. Without JavaScript the key is
// still there to select, so the button is shown only when it works.
(function () {
    'use strict';
    if (!navigator.clipboard) { return; }
    document.querySelectorAll('[data-copy-key]').forEach(function (button) {
        var label = button.textContent;
        button.hidden = false;
        button.setAttribute('aria-live', 'polite');
        button.addEventListener('click', function () {
            navigator.clipboard.writeText(button.getAttribute('data-copy-key')).then(function () {
                button.textContent = 'Másolva';
            }, function () {
                button.textContent = 'Nem sikerült';
            }).then(function () {
                window.setTimeout(function () { button.textContent = label; }, 2000);
            });
        });
    });
})();
