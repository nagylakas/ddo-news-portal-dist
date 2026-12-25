/* Admin analytics dashboard: dependency-free SVG charts and breakdown tables.
   Talks to /admin/analytics/data and /admin/analytics/realtime. Colours are
   CSS variables (admin.css), so the charts follow the colour scheme by
   themselves; nothing has to be redrawn when it changes. */
(function () {
    'use strict';

    var root = document.getElementById('analyticsRoot');
    if (!root || root.dataset.enabled !== '1') { return; }

    var i18n = window.analyticsI18n || {};
    var locale = i18n.locale || 'en-GB';

    var state = {
        range: '7d',
        from: '',
        to: '',
        metric: 'visitors',
        compare: true,
        filter: {},
        report: null,
        tabs: {
            anAcquisition: 'channels',
            anPages: 'pages',
            anTech: 'browsers',
            anGeo: 'countries',
            anEditorial: 'categories'
        }
    };

    /* ------------------------------------------------------------------ */
    /* Formatting helpers                                                   */
    /* ------------------------------------------------------------------ */

    function fmtNum(value) {
        return new Intl.NumberFormat(locale).format(value || 0);
    }

    function fmtDecimal(value) {
        return new Intl.NumberFormat(locale, {
            minimumFractionDigits: 2,
            maximumFractionDigits: 2
        }).format(value || 0);
    }

    function fmtPct(value) {
        return new Intl.NumberFormat(locale, {
            minimumFractionDigits: 1,
            maximumFractionDigits: 1
        }).format(value || 0) + '%';
    }

    function fmtUnit(value, unit) {
        return new Intl.NumberFormat(locale, { style: 'unit', unit: unit, unitDisplay: 'narrow' }).format(value);
    }

    function fmtDuration(ms) {
        var seconds = Math.round((ms || 0) / 1000);
        if (seconds < 60) { return fmtUnit(seconds, 'second'); }
        var minutes = Math.floor(seconds / 60);
        if (minutes < 60) { return fmtUnit(minutes, 'minute') + ' ' + fmtUnit(seconds % 60, 'second'); }
        return fmtUnit(Math.floor(minutes / 60), 'hour') + ' ' + fmtUnit(minutes % 60, 'minute');
    }

    /* Bucket keys are produced server-side in the site timezone, so they are
       parsed as plain components, never through Date's timezone conversion. */
    function parseBucket(bucket) {
        var datePart = bucket;
        var hour = null;
        var tIndex = bucket.indexOf('T');
        if (tIndex > 0) {
            datePart = bucket.slice(0, tIndex);
            hour = parseInt(bucket.slice(tIndex + 1), 10);
        }
        var parts = datePart.split('-');
        return {
            year: parseInt(parts[0], 10),
            month: parseInt(parts[1] || '1', 10),
            day: parseInt(parts[2] || '1', 10),
            hour: hour
        };
    }

    function formatBucket(bucket, granularity, long) {
        var parsed = parseBucket(bucket);
        var date = new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day));
        if (granularity === 'hour') {
            var hh = (parsed.hour < 10 ? '0' : '') + parsed.hour;
            if (!long) { return hh + ':00'; }
            return new Intl.DateTimeFormat(locale, {
                month: 'short', day: 'numeric', timeZone: 'UTC'
            }).format(date) + ' ' + hh + ':00';
        }
        if (granularity === 'month') {
            return new Intl.DateTimeFormat(locale, {
                year: 'numeric', month: 'short', timeZone: 'UTC'
            }).format(date);
        }
        return new Intl.DateTimeFormat(locale, long
            ? { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }
            : { month: 'short', day: 'numeric', timeZone: 'UTC' }
        ).format(date);
    }

    function escapeHTML(value) {
        return String(value == null ? '' : value)
            .replace(/&/g, '&amp;').replace(/</g, '&lt;')
            .replace(/>/g, '&gt;').replace(/"/g, '&quot;');
    }

    /* Translate well-known dimension keys to readable labels. */
    function labelFor(table, row) {
        var key = row.key || '';
        if (table === 'channels' && i18n.channels && i18n.channels[key]) { return i18n.channels[key]; }
        if (table === 'devices' && i18n.devices && i18n.devices[key]) { return i18n.devices[key]; }
        if (table === 'page_types' && i18n.pageTypes && i18n.pageTypes[key]) { return i18n.pageTypes[key]; }
        if (table === 'countries') { return countryName(key); }
        if (table === 'languages') { return languageName(key); }
        return row.label || key;
    }

    function languageName(code) {
        try { return new Intl.DisplayNames([locale], { type: 'language' }).of(code) + ' (' + code + ')'; } catch (err) { return code; }
    }

    var countryFormatter = null;
    function countryName(code) {
        if (!code) { return ''; }
        try {
            if (countryFormatter === null && typeof Intl.DisplayNames === 'function') {
                countryFormatter = new Intl.DisplayNames([locale], { type: 'region' });
            }
            if (countryFormatter) {
                return countryFormatter.of(code) + ' (' + code + ')';
            }
        } catch (err) { /* older browsers: fall through to the raw code */ }
        return code;
    }

    /* ------------------------------------------------------------------ */
    /* Time buckets                                                         */
    /* ------------------------------------------------------------------ */

    function pad2(value) { return (value < 10 ? '0' : '') + value; }

    function shiftDay(day, offset) {
        var parsed = parseBucket(day);
        return new Date(Date.UTC(parsed.year, parsed.month - 1, parsed.day + offset)).toISOString().slice(0, 10);
    }

    /* The bucket "now" falls into, in the site timezone. */
    function currentBucket(granularity, timezone) {
        var parts = {};
        new Intl.DateTimeFormat('en-CA', {
            timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23'
        }).formatToParts(new Date()).forEach(function (part) { parts[part.type] = part.value; });
        var day = parts.year + '-' + parts.month + '-' + parts.day;
        return granularity === 'hour' ? day + 'T' + parts.hour : granularity === 'month' ? day.slice(0, 7) : day;
    }

    /* The server sends only buckets with traffic, and days even for monthly
       charts. This returns every bucket of the period, the empty ones as zero.
       from and to are RFC 3339 times in the site timezone, to is exclusive. */
    function completeSeries(points, from, to, granularity) {
        var byBucket = {};
        (points || []).forEach(function (point) {
            var bucket = granularity === 'month' ? point.bucket.slice(0, 7) : point.bucket;
            var sum = byBucket[bucket] || (byBucket[bucket] = { bucket: bucket, visitors: 0, views: 0, sessions: 0 });
            sum.visitors += point.visitors || 0;
            sum.views += point.views || 0;
            sum.sessions += point.sessions || 0;
        });
        var out = [];
        function add(bucket) {
            if (!out.length || out[out.length - 1].bucket !== bucket) {
                out.push(byBucket[bucket] || { bucket: bucket, visitors: 0, views: 0, sessions: 0 });
            }
        }
        var end = (to || '').slice(0, 10);
        for (var day = (from || '').slice(0, 10); day && day < end; day = shiftDay(day, 1)) {
            if (granularity === 'hour') {
                for (var hour = 0; hour < 24; hour++) { add(day + 'T' + pad2(hour)); }
            } else {
                add(granularity === 'month' ? day.slice(0, 7) : day);
            }
        }
        return out;
    }

    /* "2026. dec. 19–25." for an inclusive pair of days. */
    function formatPeriod(from, to) {
        var a = parseBucket((from || '').slice(0, 10)), b = parseBucket(shiftDay((to || '').slice(0, 10), -1));
        var format = new Intl.DateTimeFormat(locale, { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' });
        var start = new Date(Date.UTC(a.year, a.month - 1, a.day)), end = new Date(Date.UTC(b.year, b.month - 1, b.day));
        return format.formatRange ? format.formatRange(start, end) : format.format(start) + ' – ' + format.format(end);
    }

    /* ------------------------------------------------------------------ */
    /* Charts                                                               */
    /* ------------------------------------------------------------------ */

    function emptyNote() {
        return '<p class="admin-an-empty">' + escapeHTML(i18n.noData) + '</p>';
    }

    /* Whole-number axis steps of 1, 2 or 5 times a power of ten. */
    function axisStep(max) {
        var rough = Math.max(1, max / 4);
        var magnitude = Math.pow(10, Math.floor(Math.log10(rough)));
        var normalized = rough / magnitude;
        return (normalized <= 1 ? 1 : normalized <= 2 ? 2 : normalized <= 5 ? 5 : 10) * magnitude;
    }

    function linePath(points) {
        return points.map(function (point, index) {
            return (index ? 'L' : 'M') + point[0].toFixed(1) + ' ' + point[1].toFixed(1);
        }).join(' ');
    }

    function chartedMetric() {
        return state.metric === 'views' || state.metric === 'sessions' ? state.metric : 'visitors';
    }

    function renderMainChart() {
        var container = document.getElementById('anMainChart');
        var report = state.report;
        if (!container || !report) { return; }

        var range = report.range;
        var granularity = range.granularity;
        var metric = chartedMetric();
        var series = completeSeries(report.series, range.from, range.to, granularity);
        var previous = state.compare ? completeSeries(report.previous_series, range.previous_from, range.previous_to, granularity) : [];
        // The line of the current period ends now, not at midnight.
        var now = currentBucket(granularity, range.timezone);
        var known = series.filter(function (point) { return point.bucket <= now; });
        previous = previous.slice(0, series.length);

        document.getElementById('anPeriod').textContent = formatPeriod(range.from, range.to);
        document.getElementById('anPreviousPeriod').textContent = formatPeriod(range.previous_from, range.previous_to);
        document.getElementById('anLegendPrevious').classList.toggle('d-none', !state.compare);
        renderChartTable(known, previous, granularity, metric);

        var top = Math.max.apply(null, known.concat(previous).map(function (point) { return point[metric]; }).concat(0));
        if (!top) {
            container.innerHTML = emptyNote();
            return;
        }

        // Drawn at the real size, so the labels keep theirs on every screen.
        var width = Math.max(260, container.clientWidth);
        var height = width < 600 ? 220 : 280;
        var step = axisStep(top);
        var max = step * Math.ceil(top / step);
        var pad = { top: 12, right: 12, bottom: 28, left: 14 + 8 * fmtNum(max).length };
        var plotW = width - pad.left - pad.right;
        var plotH = height - pad.top - pad.bottom;
        var stepX = series.length > 1 ? plotW / (series.length - 1) : 0;
        function place(point, index) {
            return [pad.left + index * stepX, pad.top + plotH - (point[metric] / max) * plotH];
        }

        var svg = ['<svg width="' + width + '" height="' + height + '" viewBox="0 0 ' + width + ' ' + height +
            '" tabindex="0" role="img" aria-label="' + escapeHTML((i18n[metric] || metric) + ', ' + formatPeriod(range.from, range.to)) + '">'];
        for (var value = 0; value <= max; value += step) {
            var gridY = (pad.top + plotH - (value / max) * plotH).toFixed(1);
            svg.push('<line class="admin-an-gridline" x1="' + pad.left + '" y1="' + gridY + '" x2="' + (width - pad.right) + '" y2="' + gridY + '"/>');
            svg.push('<text class="admin-an-axis" x="' + (pad.left - 10) + '" y="' + gridY + '" dy="4" text-anchor="end">' + fmtNum(value) + '</text>');
        }
        var every = Math.max(1, Math.ceil(series.length / Math.max(2, Math.floor(plotW / 80))));
        for (var i = 0; i < series.length; i += every) {
            svg.push('<text class="admin-an-axis" x="' + (pad.left + i * stepX).toFixed(1) + '" y="' + (height - 8) +
                '" text-anchor="' + (width - pad.left - i * stepX < 30 ? 'end' : 'middle') + '">' + escapeHTML(formatBucket(series[i].bucket, granularity, false)) + '</text>');
        }
        // The comparison goes first, so the current period lies on top.
        if (previous.length) {
            svg.push('<path class="admin-an-line is-previous" d="' + linePath(previous.map(place)) + '"/>');
        }
        var points = known.map(place);
        if (points.length) {
            var last = points[points.length - 1];
            svg.push('<path class="admin-an-area" d="' + linePath(points) + ' L' + last[0].toFixed(1) + ' ' + (pad.top + plotH) + ' L' + pad.left + ' ' + (pad.top + plotH) + ' Z"/>');
            svg.push('<path class="admin-an-line" d="' + linePath(points) + '"/>');
            svg.push('<circle class="admin-an-dot" r="4" cx="' + last[0].toFixed(1) + '" cy="' + last[1].toFixed(1) + '"/>');
        }
        svg.push('<line class="admin-an-cursor" y1="' + pad.top + '" y2="' + (pad.top + plotH) + '" visibility="hidden"/>');
        svg.push('<circle class="admin-an-dot" data-cursor-dot r="4" visibility="hidden"/></svg>');
        container.innerHTML = svg.join('') + '<div class="admin-an-tip d-none" aria-live="polite"></div>';

        wireChart(container, series.length, stepX, pad.left, function (index) {
            var rows = [];
            if (known[index]) { rows.push([formatBucket(known[index].bucket, granularity, true), known[index][metric], '']); }
            if (previous[index]) { rows.push([formatBucket(previous[index].bucket, granularity, true), previous[index][metric], ' class="is-previous"']); }
            return {
                y: points[index] ? points[index][1] : null,
                html: '<b>' + escapeHTML(i18n[metric] || metric) + '</b>' + rows.map(function (row) {
                    return '<div' + row[2] + '><i></i>' + escapeHTML(row[0]) + '<b>' + fmtNum(row[1]) + '</b></div>';
                }).join('')
            };
        });
    }

    /* Pointer, touch and arrow keys all move the same reading line. */
    function wireChart(container, count, stepX, left, read) {
        var svg = container.querySelector('svg');
        var tip = container.querySelector('.admin-an-tip');
        var cursor = container.querySelector('.admin-an-cursor');
        var dot = container.querySelector('[data-cursor-dot]');
        var at = -1;

        function show(index) {
            at = Math.min(count - 1, Math.max(0, index));
            var x = left + at * stepX, entry = read(at);
            cursor.setAttribute('x1', x);
            cursor.setAttribute('x2', x);
            cursor.setAttribute('visibility', 'visible');
            dot.setAttribute('visibility', entry.y === null ? 'hidden' : 'visible');
            if (entry.y !== null) { dot.setAttribute('cx', x); dot.setAttribute('cy', entry.y); }
            tip.innerHTML = entry.html;
            tip.classList.remove('d-none');
            var half = tip.offsetWidth / 2;
            tip.style.left = Math.min(Math.max(x, half), container.clientWidth - half) + 'px';
        }
        function hide() {
            at = -1;
            tip.classList.add('d-none');
            cursor.setAttribute('visibility', 'hidden');
            dot.setAttribute('visibility', 'hidden');
        }
        function follow(event) {
            show(stepX ? Math.round((event.clientX - svg.getBoundingClientRect().left - left) / stepX) : 0);
        }
        svg.addEventListener('pointermove', follow);
        svg.addEventListener('pointerdown', follow);
        svg.addEventListener('pointerleave', hide);
        svg.addEventListener('blur', hide);
        svg.addEventListener('keydown', function (event) {
            var move = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
            if (event.key === 'Escape') { hide(); }
            if (!move) { return; }
            event.preventDefault();
            show(at < 0 ? (move > 0 ? 0 : count - 1) : at + move);
        });
    }

    function renderChartTable(series, previous, granularity, metric) {
        var container = document.getElementById('anChartTable');
        if (!container) { return; }
        var head = [i18n.visitors, i18n.views, i18n.sessions];
        if (previous.length) { head.push(i18n.vsPrevious + ' (' + i18n[metric].toLowerCase() + ')'); }
        container.innerHTML = '<table class="table table-sm mb-0"><thead><tr><th scope="col">' + escapeHTML(i18n.time) + '</th>' +
            head.map(function (name) { return '<th scope="col" class="text-end">' + escapeHTML(name) + '</th>'; }).join('') +
            '</tr></thead><tbody>' + series.map(function (point, index) {
                var cells = [point.visitors, point.views, point.sessions];
                if (previous.length) { cells.push(previous[index] ? previous[index][metric] : 0); }
                return '<tr><td>' + escapeHTML(formatBucket(point.bucket, granularity, true)) + '</td>' +
                    cells.map(function (value) { return '<td class="text-end">' + fmtNum(value) + '</td>'; }).join('') + '</tr>';
            }).join('') + '</tbody></table>';
    }

    function renderSparkline(container, series, metric) {
        var values = series.map(function (point) { return point[metric] || 0; });
        var max = Math.max.apply(null, values.concat(0));
        if (!max || values.length < 2) { container.innerHTML = ''; return; }
        var path = linePath(values.map(function (value, index) {
            return [index * 100 / (values.length - 1), 30 - (value / max) * 28];
        }));
        container.innerHTML = '<svg viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true">' +
            '<path class="admin-an-area" d="' + path + ' L100 32 L0 32 Z"/><path class="admin-an-line" d="' + path + '"/></svg>';
    }

    /* One bar for each of the last 30 minutes, also for the silent ones. */
    function renderRealtimeChart(points) {
        var container = document.getElementById('anRealtimeChart');
        if (!container) { return; }
        var views = {}, minutes = [];
        (points || []).forEach(function (point) { views[point.bucket] = point.views || 0; });
        for (var ago = 29; ago >= 0; ago--) {
            var time = new Date(Date.now() - ago * 60000);
            minutes.push({ time: time, views: views[time.toISOString().slice(0, 16)] || 0 });
        }
        var max = Math.max.apply(null, minutes.map(function (minute) { return minute.views; })) || 1;
        var clock = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', timeZone: root.dataset.timezone || undefined });
        container.innerHTML = '<div class="admin-an-minutes">' + minutes.map(function (minute) {
            return '<span data-tip="' + escapeHTML(clock.format(minute.time)) + '" data-tip-value="' + fmtNum(minute.views) + '">' +
                (minute.views ? '<i style="height:' + Math.round(minute.views / max * 100) + '%"></i>' : '') + '</span>';
        }).join('') + '</div>';
    }

    /* The colour belongs to the device, whatever its rank. */
    var DEVICE_COLOURS = { desktop: 'admin-an-c1', mobile: 'admin-an-c2', tablet: 'admin-an-c3' };
    function deviceColour(key) { return DEVICE_COLOURS[key] || 'admin-an-c4'; }

    function renderDonut(rows) {
        var container = document.getElementById('anDeviceDonut');
        if (!container) { return; }
        rows = (rows || []).filter(function (row) { return row.visitors > 0; });
        var total = rows.reduce(function (sum, row) { return sum + row.visitors; }, 0);
        container.classList.toggle('d-none', !total);
        if (!total) { container.innerHTML = ''; return; }

        var radius = 58;
        var round = 2 * Math.PI * radius;
        var gap = rows.length > 1 ? 2 : 0;
        var offset = 0;
        var segments = rows.map(function (row) {
            var length = row.visitors / total * round;
            var segment = '<circle class="' + deviceColour(row.key) + '" cx="70" cy="70" r="' + radius + '" stroke-dasharray="' +
                Math.max(1, length - gap).toFixed(2) + ' ' + round.toFixed(2) + '" stroke-dashoffset="' + (-offset).toFixed(2) +
                '" data-tip="' + escapeHTML(labelFor('devices', row)) + '" data-tip-value="' + fmtPct(row.visitors / total * 100) + '"/>';
            offset += length;
            return segment;
        }).join('');
        var top = rows.reduce(function (best, row) { return row.visitors > best.visitors ? row : best; });
        container.innerHTML = '<svg viewBox="0 0 140 140" class="admin-an-donut" aria-hidden="true">' + segments +
            '<text class="admin-an-donut__value" x="70" y="70" text-anchor="middle">' + fmtPct(top.visitors / total * 100) + '</text>' +
            '<text class="admin-an-donut__label" x="70" y="88" text-anchor="middle">' + escapeHTML(labelFor('devices', top)) + '</text></svg>';
    }

    /* MongoDB $dayOfWeek is 1 = Sunday; 2023-01-01 was one. */
    function weekdayName(weekday) {
        return new Intl.DateTimeFormat(locale, { weekday: 'long', timeZone: 'UTC' }).format(new Date(Date.UTC(2023, 0, weekday)));
    }

    function renderHeatmap(cells) {
        var container = document.getElementById('anHeatmap');
        var peakNote = document.getElementById('anHeatPeak');
        if (!container) { return; }
        var peak = (cells || []).reduce(function (best, cell) { return !best || cell.views > best.views ? cell : best; }, null);
        container.parentElement.querySelector('.admin-an-heatfoot').classList.toggle('d-none', !peak);
        if (!peak) {
            container.innerHTML = emptyNote();
            return;
        }
        var grid = {};
        cells.forEach(function (cell) { grid[cell.weekday + ':' + cell.hour] = cell.views; });
        peakNote.textContent = i18n.busiest + ': ' + weekdayName(peak.weekday) + ' ' + peak.hour + ':00, ' + fmtNum(peak.views) + ' ' + i18n.colViews.toLowerCase();

        var html = ['<div class="admin-an-heatgrid" role="img" aria-label="' + escapeHTML(peakNote.textContent) + '"><span></span>'];
        for (var hour = 0; hour < 24; hour++) {
            html.push('<span>' + (hour % 3 === 0 ? hour : '') + '</span>');
        }
        // Monday first.
        [2, 3, 4, 5, 6, 7, 1].forEach(function (weekday) {
            html.push('<span>' + escapeHTML(i18n.weekdays[weekday - 1]) + '</span>');
            for (var h = 0; h < 24; h++) {
                var value = grid[weekday + ':' + h] || 0;
                var level = value === 0 ? 0 : Math.min(4, Math.floor(value / peak.views * 4) + 1);
                html.push('<i class="admin-an-l' + level + '" data-tip="' + escapeHTML(weekdayName(weekday)) + ' ' + h + ':00" data-tip-value="' + fmtNum(value) + '"></i>');
            }
        });
        html.push('</div>');
        container.innerHTML = html.join('');
    }

    /* The value of a small mark (bar, cell, segment) under the pointer. */
    var tip = document.getElementById('anTip');
    function showTip(event) {
        var mark = event.target.closest ? event.target.closest('[data-tip]') : null;
        tip.classList.toggle('d-none', !mark);
        if (!mark) { return; }
        tip.innerHTML = escapeHTML(mark.getAttribute('data-tip')) + ' <b>' + escapeHTML(mark.getAttribute('data-tip-value')) + '</b>';
        var half = tip.offsetWidth / 2;
        tip.style.left = Math.min(Math.max(event.clientX, half + 8), document.documentElement.clientWidth - half - 8) + 'px';
        tip.style.top = (event.clientY - 14) + 'px';
    }
    root.addEventListener('pointermove', showTip);
    root.addEventListener('pointerdown', showTip);
    root.addEventListener('pointerleave', function () { tip.classList.add('d-none'); });
    window.addEventListener('scroll', function () { tip.classList.add('d-none'); }, { passive: true });

    /* ------------------------------------------------------------------ */
    /* Breakdown tables                                                     */
    /* ------------------------------------------------------------------ */

    /* Which filter a table drills down into; others cannot be filtered by. */
    var FILTER_KEYS = {
        channels: 'channel',
        referrers: 'ref_host',
        devices: 'device',
        countries: 'country',
        categories: 'category',
        authors: 'author',
        page_types: 'page_type',
        pages: 'path',
        entry_pages: 'path',
        exit_pages: 'path'
    };

    /* options: compact (no third figure column and no second line), name
       (column heading), colour (class of the sample before the name), link. */
    function renderTable(containerId, table, rows, options) {
        var container = document.getElementById(containerId);
        if (!container) { return; }
        options = options || {};
        rows = rows || [];
        if (!rows.length) {
            container.innerHTML = emptyNote();
            return;
        }

        var max = rows.reduce(function (best, row) { return Math.max(best, row.views || 0); }, 0) || 1;
        var filterKey = FILTER_KEYS[table] || null;
        var isPages = table === 'pages' || table === 'entry_pages' || table === 'exit_pages';
        var showBounce = table === 'entry_pages' || table === 'exit_pages';
        function figure(text, cls) { return '<td class="text-end' + (cls || '') + '">' + text + '</td>'; }
        function heading(text, cls) { return '<th scope="col" class="text-end' + (cls || '') + '">' + escapeHTML(text) + '</th>'; }

        container.innerHTML = '<table class="table ' + (options.compact ? 'table-sm ' : '') + (filterKey ? 'table-hover ' : '') +
            'align-middle mb-0 admin-an-table"><thead><tr><th scope="col"><span class="visually-hidden">' + escapeHTML(options.name || '') + '</span></th>' +
            heading(showBounce ? i18n.colSessions : i18n.colVisitors) + heading(i18n.colViews) +
            (options.compact ? '' : heading(showBounce ? i18n.colBounce : i18n.colTime, ' d-none d-sm-table-cell')) +
            '</tr></thead><tbody>' + rows.map(function (row) {
                var label = labelFor(table, row) || i18n.unknown;
                var name = escapeHTML(label);
                if (options.link) {
                    name = '<a class="admin-row-title" href="' + escapeHTML(row.key) + '" target="_blank" rel="noopener nofollow">' + name + '</a>';
                } else if (filterKey) {
                    name = '<button type="button" class="admin-row-title" data-filter-key="' + filterKey + '" data-filter-value="' + escapeHTML(row.key) +
                        '" title="' + escapeHTML(i18n.filterBy + ': ' + label) + '">' + name + '</button>';
                }
                return '<tr><td><div class="admin-an-name">' + (options.colour ? '<i class="' + options.colour(row.key) + '"></i>' : '') + name + '</div>' +
                    (!options.compact && isPages && row.label && row.label !== row.key ? '<div class="admin-an-name is-path">' + escapeHTML(row.key) + '</div>' : '') +
                    '<div class="admin-an-bar" aria-hidden="true"><i style="width:' + ((row.views || 0) / max * 100).toFixed(1) + '%"></i></div></td>' +
                    figure(fmtNum(row.visitors)) + figure(fmtNum(row.views)) +
                    (options.compact ? '' : figure(showBounce ? fmtPct(row.bounce_rate) : fmtDuration(row.avg_engagement_ms), ' d-none d-sm-table-cell')) + '</tr>';
            }).join('') + '</tbody></table>';
    }

    /* The table behind the open tab of a card. */
    function renderTab(containerId) {
        var tab = root.querySelector('[data-target="' + containerId + '"] .active');
        var breakdowns = (state.report && state.report.breakdowns) || {};
        renderTable(containerId, state.tabs[containerId], breakdowns[state.tabs[containerId]], { name: tab ? tab.textContent : '' });
    }

    /* ------------------------------------------------------------------ */
    /* KPI cards                                                            */
    /* ------------------------------------------------------------------ */

    function kpiValue(summary, metric) {
        summary = summary || {};
        switch (metric) {
            case 'visitors': return summary.visitors || 0;
            case 'views': return summary.views || 0;
            case 'sessions': return summary.sessions || 0;
            case 'views_per_session': return summary.views_per_session || 0;
            case 'avg_engagement': return summary.avg_engagement_ms || 0;
            case 'engagement_rate': return summary.engagement_rate || 0;
            case 'bounce_rate': return summary.bounce_rate || 0;
            case 'outbound': return summary.outbound || 0;
            default: return 0;
        }
    }

    function kpiDisplay(metric, value) {
        switch (metric) {
            case 'views_per_session': return fmtDecimal(value);
            case 'avg_engagement': return fmtDuration(value);
            case 'engagement_rate':
            case 'bounce_rate': return fmtPct(value);
            default: return fmtNum(value);
        }
    }

    function renderKpis() {
        var report = state.report;
        if (!report) { return; }
        var series = completeSeries(report.series, report.range.from, report.range.to, report.range.granularity);
        var now = currentBucket(report.range.granularity, report.range.timezone);
        series = series.filter(function (point) { return point.bucket <= now; });

        Array.prototype.forEach.call(document.querySelectorAll('#anKpis [data-metric]'), function (card) {
            var metric = card.getAttribute('data-metric');
            var current = kpiValue(report.summary, metric);
            var previous = kpiValue(report.previous, metric);

            card.querySelector('[data-role="value"]').textContent = kpiDisplay(metric, current);

            var deltaEl = card.querySelector('[data-role="delta"]');
            var change = previous ? ((current - previous) / previous) * 100 : 0;
            var flat = Math.abs(change) < 0.05;
            var good = deltaEl.getAttribute('data-invert') === '1' ? change < 0 : change > 0;
            deltaEl.textContent = !previous ? '' : flat ? fmtPct(0) : (change > 0 ? '▲ ' : '▼ ') + fmtPct(Math.abs(change));
            deltaEl.className = 'admin-an-delta' + (!previous || flat ? '' : good ? ' is-up' : ' is-down');
            deltaEl.title = previous ? i18n.vsPrevious + ': ' + kpiDisplay(metric, previous) : '';

            var spark = card.querySelector('[data-role="spark"]');
            if (spark) {
                renderSparkline(spark, series, metric);
                card.classList.toggle('is-selected', metric === state.metric);
                card.setAttribute('aria-pressed', String(metric === state.metric));
            }
        });
    }

    /* ------------------------------------------------------------------ */
    /* Filters                                                              */
    /* ------------------------------------------------------------------ */

    function dimensionLabel(key) {
        return (i18n.dimensions && i18n.dimensions[key]) || key;
    }

    /* Shows the same readable label in the chip that the table row carried. */
    function filterValueLabel(key, value) {
        if (key === 'channel' && i18n.channels && i18n.channels[value]) { return i18n.channels[value]; }
        if (key === 'device' && i18n.devices && i18n.devices[value]) { return i18n.devices[value]; }
        if (key === 'page_type' && i18n.pageTypes && i18n.pageTypes[value]) { return i18n.pageTypes[value]; }
        if (key === 'country') { return countryName(value); }
        return value;
    }

    function renderFilters() {
        var container = document.getElementById('anFilters');
        if (!container) { return; }
        var keys = Object.keys(state.filter).filter(function (key) { return state.filter[key]; });
        if (!keys.length) {
            container.classList.add('d-none');
            container.innerHTML = '';
            return;
        }
        container.classList.remove('d-none');
        container.innerHTML = '<i class="bi bi-funnel" aria-hidden="true"></i>' + keys.map(function (key) {
            var text = dimensionLabel(key) + ': ' + filterValueLabel(key, state.filter[key]);
            return '<span class="admin-an-chip">' + escapeHTML(text) +
                '<button type="button" data-clear="' + escapeHTML(key) + '" title="' + escapeHTML(i18n.clearFilter) + '" aria-label="' +
                escapeHTML(i18n.clearFilter + ': ' + text) + '"><i class="bi bi-x-lg" aria-hidden="true"></i></button></span>';
        }).join('') + (keys.length > 1 ? '<button type="button" class="btn btn-sm btn-outline-secondary" data-clear="*">' +
            escapeHTML(i18n.clearFilter) + '</button>' : '');
    }

    /* ------------------------------------------------------------------ */
    /* Data loading                                                         */
    /* ------------------------------------------------------------------ */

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

    function setLoading(active) {
        var loader = document.getElementById('anLoading');
        if (loader) { loader.classList.toggle('d-none', !active); }
        root.classList.toggle('is-loading', active);
    }

    var requestCount = 0;

    function loadReport() {
        var request = ++requestCount;
        var failed = document.getElementById('anError');
        setLoading(true);
        fetch('/admin/analytics/data?' + buildQuery().toString(), { credentials: 'same-origin' })
            .then(function (response) {
                if (!response.ok) { throw new Error('HTTP ' + response.status); }
                return response.json();
            })
            .then(function (report) {
                // A slower answer to an earlier choice must not replace the latest one.
                if (request !== requestCount) { return; }
                state.report = report;
                failed.classList.add('d-none');
                renderAll();
            })
            .catch(function (error) {
                console.error('analytics load failed', error);
                if (request === requestCount) { failed.classList.remove('d-none'); }
            })
            .finally(function () { if (request === requestCount) { setLoading(false); } });
    }

    function loadRealtime() {
        fetch('/admin/analytics/realtime', { credentials: 'same-origin' })
            .then(function (response) { return response.ok ? response.json() : null; })
            .then(function (data) {
                if (!data) { return; }
                var active = document.getElementById('anActiveVisitors');
                if (active) { active.textContent = fmtNum(data.active_visitors); }
                renderRealtimeChart(data.per_minute);
                renderTable('anRealtimePages', 'pages', (data.top_pages || []).slice(0, 3), { compact: true, name: i18n.dimensions.path });
            })
            .catch(function () { /* the realtime strip is best-effort */ });
    }

    function renderAll() {
        var report = state.report;
        if (!report) { return; }
        var breakdowns = report.breakdowns || {};

        renderKpis();
        renderMainChart();
        renderFilters();

        ['anAcquisition', 'anPages', 'anTech', 'anGeo', 'anEditorial'].forEach(renderTab);
        renderTable('anDevices', 'devices', breakdowns.devices, { compact: true, colour: deviceColour, name: i18n.dimensions.device });
        renderDonut(breakdowns.devices);
        renderHeatmap(report.heatmap);
        renderTable('anOutbound', 'outbound', breakdowns.outbound, { compact: true, link: true });
        showRange(report.range);
        updateExport();
    }

    /* The date fields show the period in view, ready to be changed. */
    function showRange(range) {
        var from = document.getElementById('anCustomFrom'), to = document.getElementById('anCustomTo');
        if (from.contains(document.activeElement) || to.contains(document.activeElement)) { return; }
        from.value = range.from.slice(0, 10);
        to.value = shiftDay(range.to.slice(0, 10), -1);
    }

    /* The export holds the table open in the Pages card. */
    function updateExport() {
        var params = buildQuery();
        params.set('table', state.tabs.anPages);
        document.getElementById('anExport').href = '/admin/analytics/export?' + params.toString();
    }

    /* ------------------------------------------------------------------ */
    /* Events                                                               */
    /* ------------------------------------------------------------------ */

    var rangeGroup = document.getElementById('anRangeGroup');
    if (rangeGroup) {
        rangeGroup.addEventListener('click', function (event) {
            var button = event.target.closest('[data-range]');
            if (!button) { return; }
            state.range = button.getAttribute('data-range');
            Array.prototype.forEach.call(rangeGroup.querySelectorAll('[data-range]'), function (item) {
                item.classList.toggle('active', item === button);
                item.setAttribute('aria-pressed', String(item === button));
            });
            loadReport();
        });
    }

    var customApply = document.getElementById('anCustomApply');
    if (customApply) {
        customApply.addEventListener('click', function () {
            var fromField = document.getElementById('anCustomFrom'), toField = document.getElementById('anCustomTo');
            var from = fromField.value, to = toField.value;
            if (!from || !to) { (from ? toField : fromField).focus(); return; }
            if (from > to) { var swap = from; from = to; to = swap; }
            state.range = 'custom';
            state.from = from;
            state.to = to;
            if (rangeGroup) {
                Array.prototype.forEach.call(rangeGroup.querySelectorAll('[data-range]'), function (item) {
                    item.classList.remove('active');
                    item.setAttribute('aria-pressed', 'false');
                });
            }
            loadReport();
        });
    }

    var refresh = document.getElementById('anRefresh');
    if (refresh) {
        refresh.addEventListener('click', function () {
            loadReport();
            loadRealtime();
        });
    }

    var compare = document.getElementById('anCompare');
    if (compare) {
        compare.addEventListener('change', function () {
            state.compare = compare.checked;
            renderMainChart();
        });
    }

    root.addEventListener('click', function (event) {
        var metric = event.target.closest('button[data-metric]');
        if (metric) {
            state.metric = metric.getAttribute('data-metric');
            document.getElementById('anChartTitle').textContent = i18n[state.metric];
            renderKpis();
            renderMainChart();
            return;
        }

        var tab = event.target.closest('.admin-an-tab');
        if (tab) {
            var group = tab.parentElement;
            var targetId = group.getAttribute('data-target');
            Array.prototype.forEach.call(group.querySelectorAll('.admin-an-tab'), function (item) {
                item.classList.toggle('active', item === tab);
                item.setAttribute('aria-pressed', String(item === tab));
            });
            state.tabs[targetId] = tab.getAttribute('data-key');
            if (state.report) { renderTab(targetId); }
            updateExport();
            return;
        }

        var clear = event.target.closest('[data-clear]');
        if (clear) {
            var key = clear.getAttribute('data-clear');
            if (key === '*') { state.filter = {}; } else { delete state.filter[key]; }
            loadReport();
            return;
        }

        // The whole table row works, its name button is there for the keyboard.
        var row = event.target.closest('tr');
        var pick = row && row.querySelector('[data-filter-key]');
        if (pick) {
            state.filter[pick.getAttribute('data-filter-key')] = pick.getAttribute('data-filter-value');
            loadReport();
        }
    });

    // The width also changes when the sidebar is hidden, without a window resize.
    var chartBox = document.getElementById('anMainChart'), drawnWidth = chartBox.clientWidth, redraw;
    new ResizeObserver(function () {
        if (chartBox.clientWidth === drawnWidth) { return; }
        drawnWidth = chartBox.clientWidth;
        clearTimeout(redraw);
        redraw = setTimeout(renderMainChart, 100);
    }).observe(chartBox);

    loadReport();
    loadRealtime();
    setInterval(function () {
        if (!document.hidden) { loadRealtime(); }
    }, 15000);
    setInterval(function () {
        if (!document.hidden) { loadReport(); }
    }, 300000);
})();
