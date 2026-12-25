// Admin audit log browser — dependency-free. Talks to /admin/audit/data,
// /admin/audit/verify and /admin/audit/export. Mirrors the analytics
// dashboard's state/query pattern: state.filter keys ARE the query params.
(function () {
    'use strict';

    var root = document.getElementById('auditRoot');
    if (!root || root.dataset.enabled !== '1') { return; }

    var i18n = window.auditI18n || {};
    var locale = i18n.locale || 'en-GB';

    var state = {
        range: '7d',
        from: '',
        to: '',
        filter: { module: '', action: '', outcome: '', actor: '', ip: '', q: '' },
        cursor: '',
        loading: false
    };

    function el(id) { return document.getElementById(id); }

    function escapeHTML(s) {
        if (s === null || s === undefined) { return ''; }
        return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
    }

    function fmtTime(iso) {
        var d = new Date(iso);
        if (isNaN(d.getTime())) { return escapeHTML(iso); }
        return d.toLocaleDateString(locale) + ' ' + d.toLocaleTimeString(locale);
    }

    function buildQuery() {
        var params = new URLSearchParams();
        params.set('range', state.range);
        if (state.range === 'custom') {
            params.set('from', state.from);
            params.set('to', state.to);
        }
        Object.keys(state.filter).forEach(function (key) {
            if (state.filter[key]) { params.set(key, state.filter[key]); }
        });
        return params;
    }

    function outcomeBadge(outcome) {
        var cls = { success: 'text-bg-success', failure: 'text-bg-danger', denied: 'text-bg-warning' }[outcome] || 'text-bg-secondary';
        var label = (i18n.outcomes && i18n.outcomes[outcome]) || outcome;
        return '<span class="badge ' + cls + '">' + escapeHTML(label) + '</span>';
    }

    function actorCell(e) {
        if (e.actor_type === 'admin') {
            var name = e.actor_name || e.actor_email || 'admin';
            return '<span class="admin-row-title">' + escapeHTML(name) + '</span>' +
                (e.actor_email ? '<div class="admin-row-meta"><span>' + escapeHTML(e.actor_email) + '</span></div>' : '');
        }
        return '<span class="text-muted">' + escapeHTML((i18n.actors && i18n.actors[e.actor_type]) || e.actor_type) + '</span>';
    }

    function targetCell(e) {
        if (!e.target_type && !e.target_id && !e.target_label) { return '<span class="text-muted">—</span>'; }
        var label = e.target_label || e.target_id || '';
        return '<span>' + escapeHTML(label) + '</span>' +
            (e.target_type ? '<div class="admin-row-meta"><span>' + escapeHTML(e.target_type) + '</span></div>' : '');
    }

    function detailRow(e) {
        var facts = [];
        function fact(name, html) { facts.push('<dt>' + escapeHTML(name) + '</dt><dd>' + html + '</dd>'); }
        fact(i18n.detailRequest || 'Request', '<code>' + escapeHTML(e.method || '') + ' ' + escapeHTML(e.path || '') + '</code> → ' + escapeHTML(String(e.status || '')));
        if (e.duration_ms !== undefined) { fact(i18n.detailDuration || 'Duration', escapeHTML(String(e.duration_ms)) + ' ms'); }
        Object.keys(e.detail || {}).sort().forEach(function (k) {
            var v = e.detail[k];
            if (typeof v === 'object') { try { v = JSON.stringify(v); } catch (err) { v = String(v); } }
            fact(k, escapeHTML(String(v)));
        });
        fact('#', escapeHTML(String(e.seq)));
        fact(i18n.detailHash || 'Hash', '<code>' + escapeHTML(e.hash || '') + '</code>');
        fact(i18n.detailPrevHash || 'Previous hash', '<code>' + escapeHTML(e.prev_hash || '') + '</code>');
        return '<dl class="admin-audit-detail">' + facts.join('') + '</dl>';
    }

    function renderRows(events, append) {
        var body = el('auditTableBody');
        if (!append) { body.innerHTML = ''; }
        if (!append && events.length === 0) {
            body.innerHTML = '<tr><td colspan="7" class="text-center text-muted py-4">' + escapeHTML(i18n.noEvents || 'No events') + '</td></tr>';
            return;
        }
        var html = events.map(function (e, idx) {
            var rowId = 'auditDetail-' + e.seq + '-' + idx;
            return '<tr class="audit-row" data-target="' + rowId + '">' +
                '<td class="text-nowrap text-muted">' + fmtTime(e.ts) + '</td>' +
                '<td>' + actorCell(e) + '</td>' +
                '<td><code>' + escapeHTML(e.action) + '</code></td>' +
                '<td class="admin-col-target">' + targetCell(e) + '</td>' +
                '<td>' + outcomeBadge(e.outcome) + '</td>' +
                '<td class="text-muted text-nowrap">' + escapeHTML(e.ip || '') + '</td>' +
                '<td class="text-end"><button type="button" class="btn btn-sm btn-outline-secondary" aria-expanded="false" aria-controls="' + rowId + '" title="' + escapeHTML(i18n.detailToggle || 'Details') + '" aria-label="' + escapeHTML((i18n.detailToggle || 'Details') + ': ' + e.action) + '"><i class="bi bi-chevron-down" aria-hidden="true"></i></button></td>' +
                '</tr>' +
                '<tr id="' + rowId + '" class="admin-row-form d-none"><td colspan="7">' + detailRow(e) + '</td></tr>';
        }).join('');
        body.insertAdjacentHTML('beforeend', html);
    }

    function renderFacets(data) {
        var wrap = el('auditFacets');
        if (!wrap) { return; }
        var parts = [];
        if (data.total !== undefined) {
            var total = String(data.total) + (data.total_capped ? '+' : '');
            parts.push('<strong>' + escapeHTML(total) + ' ' + escapeHTML(i18n.totalEvents || 'events') + '</strong>');
        }
        var outcomes = (data.facets && data.facets.outcomes) || {};
        ['success', 'failure', 'denied', 'attempt'].forEach(function (o) {
            if (outcomes[o]) {
                parts.push(outcomeBadge(o).replace('</span>', ' ' + outcomes[o] + '</span>'));
            }
        });
        wrap.innerHTML = parts.join('');
        el('auditTotal').textContent = '';
    }

    function renderVerify(status) {
        var chip = el('auditVerifyChip');
        var info = el('auditVerifyInfo');
        if (!chip || !status) { return; }
        if (status.running) {
            chip.className = 'badge text-bg-info';
            chip.textContent = i18n.integrityRunning || 'Running…';
            info.textContent = '';
            return;
        }
        if (!status.ran) {
            chip.className = 'badge text-bg-secondary';
            chip.textContent = i18n.integrityUnknown || 'Not verified';
            info.textContent = '';
            return;
        }
        if (status.ok) {
            chip.className = 'badge text-bg-success';
            chip.textContent = i18n.integrityOk || 'Intact';
            info.textContent = String(status.checked) + ' ' + (i18n.verifyChecked || 'checked');
        } else {
            chip.className = 'badge text-bg-danger';
            chip.textContent = (i18n.integrityBroken || 'Broken at seq %d').replace('%d', String(status.broken_at_seq || 0));
            info.textContent = status.reason || '';
        }
    }

    function rebuildExportLinks() {
        var params = buildQuery();
        params.set('format', 'csv');
        el('auditExportCsv').href = '/admin/audit/export?' + params.toString();
        params.set('format', 'ndjson');
        el('auditExportNdjson').href = '/admin/audit/export?' + params.toString();
    }

    function load(append) {
        if (state.loading) { return; }
        state.loading = true;
        var params = buildQuery();
        if (append && state.cursor) { params.set('cursor', state.cursor); }
        fetch('/admin/audit/data?' + params.toString(), { credentials: 'same-origin' })
            .then(function (r) { if (!r.ok) { throw new Error('HTTP ' + r.status); } return r.json(); })
            .then(function (data) {
                renderRows(data.events || [], append);
                if (!append) { renderFacets(data); }
                renderVerify(data.verify);
                state.cursor = data.next_cursor || '';
                el('auditLoadMore').classList.toggle('d-none', !data.has_more);
                rebuildExportLinks();
            })
            .catch(function () {
                if (!append) {
                    el('auditTableBody').innerHTML = '<tr><td colspan="7" class="text-center text-danger py-4">' +
                        escapeHTML(i18n.loadError || 'Load error') + '</td></tr>';
                }
            })
            .finally(function () { state.loading = false; });
    }

    function readFilters() {
        document.querySelectorAll('[data-filter]').forEach(function (input) {
            state.filter[input.getAttribute('data-filter')] = input.value.trim();
        });
        var from = el('auditFrom').value;
        var to = el('auditTo').value;
        if (from && to) {
            state.range = 'custom';
            state.from = from;
            state.to = to;
            markRange('');
        }
    }

    function markRange(range) {
        document.querySelectorAll('#auditRangeGroup .btn').forEach(function (b) {
            var on = b.getAttribute('data-range') === range;
            b.classList.toggle('active', on);
            b.setAttribute('aria-pressed', String(on));
        });
    }

    // ─── Events ───

    document.addEventListener('click', function (event) {
        var rangeBtn = event.target.closest('#auditRangeGroup .btn');
        if (rangeBtn) {
            state.range = rangeBtn.getAttribute('data-range');
            markRange(state.range);
            el('auditFrom').value = '';
            el('auditTo').value = '';
            state.cursor = '';
            load(false);
            return;
        }
        var row = event.target.closest('.audit-row');
        if (row) {
            // Selecting text in a row must not fold it.
            if (String(window.getSelection())) { return; }
            var detail = el(row.getAttribute('data-target'));
            var open = !detail.classList.toggle('d-none');
            var toggle = row.querySelector('button');
            toggle.setAttribute('aria-expanded', String(open));
            toggle.firstElementChild.className = 'bi bi-chevron-' + (open ? 'up' : 'down');
        }
    });

    el('auditFilter').addEventListener('submit', function (event) {
        event.preventDefault();
        readFilters();
        state.cursor = '';
        load(false);
    });

    el('auditReset').addEventListener('click', function () {
        document.querySelectorAll('[data-filter]').forEach(function (input) { input.value = ''; });
        el('auditFrom').value = '';
        el('auditTo').value = '';
        state.filter = { module: '', action: '', outcome: '', actor: '', ip: '', q: '' };
        state.range = '7d';
        state.cursor = '';
        markRange('7d');
        load(false);
    });

    el('auditLoadMore').addEventListener('click', function () { load(true); });

    // ─── Verify ───

    var verifyPoll = null;
    function pollVerify() {
        fetch('/admin/audit/verify', { credentials: 'same-origin' })
            .then(function (r) { return r.ok ? r.json() : null; })
            .then(function (status) {
                if (!status) { return; }
                renderVerify(status);
                if (!status.running && verifyPoll) {
                    clearInterval(verifyPoll);
                    verifyPoll = null;
                }
            })
            .catch(function () {});
    }

    el('auditVerifyBtn').addEventListener('click', function () {
        fetch('/admin/audit/verify', { method: 'POST', credentials: 'same-origin' })
            .then(function (r) {
                // 409: a verification is already running.
                if (!r.ok && r.status !== 409) { throw new Error('HTTP ' + r.status); }
                renderVerify({ running: true });
                if (!verifyPoll) { verifyPoll = setInterval(pollVerify, 3000); }
            })
            .catch(function () { el('auditVerifyInfo').textContent = i18n.verifyFailed || 'The verification could not be started.'; });
    });

    // ─── Boot ───
    markRange(state.range);
    load(false);
})();
