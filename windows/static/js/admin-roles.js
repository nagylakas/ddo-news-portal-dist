/* Permission matrix of the role editor: whole-module ticks, counter and filter. */
(function () {
    'use strict';

    var form = document.getElementById('role-form');
    if (!form) { return; }

    var groups = form.querySelectorAll('[data-role-group]');
    var counter = document.getElementById('role-count');
    var filter = document.getElementById('role-filter');
    var nothing = document.getElementById('role-filter-empty');

    function keysOf(group) { return group.querySelectorAll('[data-role-key]'); }

    function sync(group) {
        var all = group.querySelector('[data-role-all]');
        var keys = keysOf(group);
        var ticked = Array.prototype.filter.call(keys, function (key) { return key.checked; }).length;
        // The module box means "module.*", which also covers actions added later.
        // That must stay a deliberate choice: ticking every row by hand does not
        // set it, and unticking any row clears it.
        if (ticked < keys.length) { all.checked = false; }
        all.indeterminate = ticked > 0 && !all.checked;
    }

    function count() {
        counter.textContent = String(form.querySelectorAll('[data-role-key]:checked').length);
    }

    Array.prototype.forEach.call(groups, function (group) {
        var all = group.querySelector('[data-role-all]');
        all.addEventListener('change', function () {
            Array.prototype.forEach.call(keysOf(group), function (key) { key.checked = all.checked; });
            sync(group);
            count();
        });
        Array.prototype.forEach.call(keysOf(group), function (key) {
            key.addEventListener('change', function () { sync(group); count(); });
        });
        sync(group);
    });

    // The search box is no part of the role: it neither saves the form on
    // Enter nor counts as an unsaved change.
    filter.addEventListener('keydown', function (event) { if (event.key === 'Enter') { event.preventDefault(); } });
    filter.addEventListener('change', function (event) { event.stopPropagation(); });
    filter.addEventListener('input', function (event) {
        event.stopPropagation();
        var term = filter.value.trim().toLowerCase(), found = 0;
        Array.prototype.forEach.call(groups, function (group) {
            var visible = 0;
            Array.prototype.forEach.call(group.querySelectorAll('[data-role-row]'), function (row) {
                var match = !term || row.getAttribute('data-search').indexOf(term) !== -1;
                row.classList.toggle('d-none', !match);
                if (match) { visible++; }
            });
            found += visible;
            group.classList.toggle('d-none', visible === 0);
        });
        nothing.classList.toggle('d-none', found > 0);
    });

    count();
}());
