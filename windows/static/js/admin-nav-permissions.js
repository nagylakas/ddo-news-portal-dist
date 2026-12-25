/* Hides the menu items the account cannot open. This only tidies the menu: the
   server decides on every request, whatever is visible here. The last answer is
   kept for the tab, so the menu does not jump on every page load. */
(function () {
    'use strict';

    var KEY = 'ddo.admin.hidden';
    var links = Array.prototype.slice.call(document.querySelectorAll(
        '.admin-nav a[href^="/admin"], [data-admin-create] a[href^="/admin"], [data-admin-account] a.dropdown-item[href^="/admin"]'));
    if (!links.length || !window.fetch) { return; }
    var known = links.map(function (link) { return link.getAttribute('href'); });

    function each(list, fn) { Array.prototype.forEach.call(list, fn); }

    function apply(paths) {
        var hidden = {};
        paths.forEach(function (path) { hidden[path] = true; });
        links.forEach(function (link, index) {
            var item = link.closest('li'), blocked = !!hidden[known[index]], under = item && item.querySelector('ul');
            link.setAttribute('href', known[index]);
            if (under) {
                // The page itself may be closed while a sub-page is open: the
                // entry then leads to the first page that can be opened.
                var open = Array.prototype.filter.call(under.querySelectorAll('a'), function (sub) { return !hidden[sub.getAttribute('href')]; });
                if (blocked && open.length) {
                    blocked = false;
                    link.setAttribute('href', open[0].getAttribute('href'));
                    under.hidden = false;
                }
            }
            (item || link).classList.toggle('d-none', blocked);
        });
        // A section or menu without a single visible entry goes too.
        each(document.querySelectorAll('.admin-nav__section, [data-admin-create]'), function (section) {
            var visible = Array.prototype.some.call(section.querySelectorAll('li'), function (item) {
                return !item.classList.contains('d-none');
            });
            section.classList.toggle('d-none', !visible);
        });
    }

    try { apply(JSON.parse(sessionStorage.getItem(KEY) || '[]')); } catch (e) { /* no cached answer */ }

    fetch('/admin/account/visible-links', {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json', 'Accept': 'application/json' },
        body: JSON.stringify({ paths: known })
    }).then(function (response) {
        return response.ok ? response.json() : { hidden: [] };
    }).then(function (result) {
        apply(result.hidden || []);
        try { sessionStorage.setItem(KEY, JSON.stringify(result.hidden || [])); } catch (e) { /* private mode */ }
    }).catch(function () { /* the menu stays as it is */ });
}());
