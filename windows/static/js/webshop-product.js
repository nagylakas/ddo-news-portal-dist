/* Product pictures: a thumbnail shows its picture in place, the large picture
   opens the gallery of galleries.js. Without JavaScript the thumbnails are plain
   links to the pictures. */
(function () {
  'use strict';
  var box = document.querySelector('[data-product-gallery]');
  var main = box && box.querySelector('[data-product-image]');
  if (!main) return;
  var thumbs = Array.prototype.slice.call(box.querySelectorAll('[data-product-thumb]'));
  var title = main.alt;
  var images = thumbs.length ? thumbs.map(function (t) { return { url: t.href, title: t.querySelector('img').alt }; }) : [{ url: main.src, title: title }];
  var current = 0;

  function select(index) {
    current = index;
    main.src = images[index].url;
    main.alt = images[index].title;
    thumbs.forEach(function (t, i) {
      if (i === index) t.setAttribute('aria-current', 'true'); else t.removeAttribute('aria-current');
    });
  }
  thumbs.forEach(function (t, i) {
    t.addEventListener('click', function (e) {
      if (e.ctrlKey || e.metaKey || e.shiftKey) return; // open in a new tab as usual
      e.preventDefault();
      select(i);
    });
  });

  function enlarge() { window.openGallery(images, current, title, main); }
  document.addEventListener('DOMContentLoaded', function () { // galleries.js runs after this file
    if (typeof window.openGallery !== 'function') return;
    main.setAttribute('role', 'button');
    main.setAttribute('aria-haspopup', 'dialog');
    main.tabIndex = 0;
    main.addEventListener('click', enlarge);
    main.addEventListener('keydown', function (e) {
      if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); enlarge(); }
    });
  });
}());
