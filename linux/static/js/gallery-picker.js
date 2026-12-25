/* window.openGalleryPicker(textarea or its id): choose a gallery and insert it
 * into the text as a gallery block. Used by the article and page editors. */
(function () {
  'use strict';
  var text = document.documentElement.lang === 'hu' ? {
    title: 'Galéria beszúrása', search: 'Galéria keresése', loading: 'Betöltés…', close: 'Bezárás', count: 'kép',
    none: 'Nincs találat.', empty: 'Még nincs galéria.', error: 'A galériák nem tölthetők be.'
  } : {
    title: 'Insert gallery', search: 'Search galleries', loading: 'Loading…', close: 'Close', count: 'pictures',
    none: 'No matches.', empty: 'No galleries yet.', error: 'The galleries cannot be loaded.'
  };
  function insert(target, id) {
    var el = typeof target === 'string' ? document.getElementById(target) : target;
    if (!el) return;
    var block = '```gallery\n' + id + '\n[1-4]\n```';
    var start = el.selectionStart || el.value.length, end = el.selectionEnd || start;
    el.value = el.value.slice(0, start) + block + el.value.slice(end);
    el.focus(); el.selectionStart = el.selectionEnd = start + block.length;
    el.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function esc(v) { var e = document.createElement('span'); e.textContent = v || ''; return e.innerHTML.replace(/"/g, '&quot;'); }
  function note(message, tone) { return '<p class="text-' + (tone || 'muted') + ' mb-0" role="status">' + esc(message) + '</p>'; }
  window.openGalleryPicker = function (target) {
    var root = document.createElement('div'); root.className = 'modal fade'; root.tabIndex = -1; root.setAttribute('aria-label', text.title);
    root.innerHTML = '<div class="modal-dialog modal-lg modal-dialog-scrollable"><div class="modal-content"><div class="modal-header"><h2 class="modal-title">' + esc(text.title) + '</h2><button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="' + esc(text.close) + '"></button></div><div class="modal-body"><input class="form-control mb-3" type="search" placeholder="' + esc(text.search) + '" aria-label="' + esc(text.search) + '"><div class="list-group">' + note(text.loading) + '</div></div></div></div>';
    document.body.appendChild(root);
    var modal = new bootstrap.Modal(root), list = root.querySelector('.list-group'), search = root.querySelector('input'), galleries = [];
    function row(g) {
      var images = g.images || [];
      var preview = images.slice(0, 4).map(function (i) { return '<img src="' + esc(i.url) + '" alt="" class="gallery-picker-thumb">'; }).join('');
      return '<button type="button" class="list-group-item list-group-item-action d-flex align-items-center gap-3" data-id="' + esc(g.id) + '"><span class="gallery-picker-previews">' + preview + '</span><span><strong>' + esc(g.title) + '</strong><small class="d-block text-muted">' + images.length + ' ' + esc(text.count) + '</small></span></button>';
    }
    function draw() {
      var q = search.value.toLowerCase().trim(), visible = galleries.filter(function (g) { return !q || (g.title || '').toLowerCase().indexOf(q) >= 0; });
      list.innerHTML = visible.length ? visible.map(row).join('') : note(galleries.length ? text.none : text.empty);
    }
    search.addEventListener('input', draw);
    list.addEventListener('click', function (e) { var picked = e.target.closest('[data-id]'); if (!picked) return; insert(target, picked.dataset.id); modal.hide(); });
    root.addEventListener('hidden.bs.modal', function () { root.remove(); }); modal.show();
    fetch('/admin/galleries/picker').then(function (r) { if (!r.ok) throw new Error(); return r.json(); }).then(function (data) { galleries = data || []; draw(); search.focus(); }).catch(function () { list.innerHTML = note(text.error, 'danger'); });
  };
}());
