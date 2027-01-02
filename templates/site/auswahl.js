/* Auswahl als PDF (#829, Q613): Kapitel im Browser zu einer PDF zusammenfügen.
   pdf-lib liegt mitgeliefert daneben (pdf-lib.min.js, feste Fassung, MIT – siehe pdf-lib.LICENSE und pdf-lib.NOTICE);
   kein CDN, kein fremder Host. Es wird nichts hochgeladen: die Kapitel-PDFs kommen von dieser Website, das
   Zusammenfügen läuft im Browser. Erzeugt werden die Titelseite mit der Auswahl, je Buch eine Schlussseite mit
   Lizenz, Quelle und Hinweisen sowie eine durchlaufende Seitenzahl. */
(function (root) {
  'use strict';

  var A5 = [420, 595];
  // Zeichen, die die mitgelieferten Standardschriften (WinAnsi) nicht kennen, werden ersetzt; sonst bricht pdf-lib ab.
  var NOT_WINANSI = /[^\t\n\r\u0020-\u007e\u00a0-\u00ff\u20ac\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\u017d\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\u017e\u0178]/g;

  function safe(value) {
    return String(value == null ? '' : value).replace(NOT_WINANSI, '?');
  }

  /* Beschriftung und Wert: steht die Beschriftung schon im Wert („Lizenz: MIT“), erscheint sie nicht doppelt. */
  function labelled(label, value) {
    var head = safe(label).replace(/:\s*$/, '');
    var body = safe(value);
    return body.toLowerCase().indexOf(head.toLowerCase()) === 0 ? body : head + ': ' + body;
  }

  function wrap(value, font, size, width) {
    var words = safe(value).split(/\s+/).filter(Boolean);
    var lines = [];
    var line = '';
    words.forEach(function (word) {
      var next = line ? line + ' ' + word : word;
      if (!line || font.widthOfTextAtSize(next, size) <= width) {
        line = next;
      } else {
        lines.push(line);
        line = word;
      }
    });
    if (line) lines.push(line);
    return lines;
  }

  /* Auswahl in Seitenreihenfolge: je Buch die gewählten Kapitel, in der Reihenfolge des Verzeichnisses. */
  function plan(manifest, chosen) {
    var wanted = {};
    (chosen || []).forEach(function (name) { wanted[name] = true; });
    return (manifest.books || []).map(function (book) {
      return {
        book: book,
        chapters: (book.chapters || []).filter(function (c) { return wanted[book.slug + '/' + c.number]; })
      };
    }).filter(function (entry) { return entry.chapters.length > 0; });
  }

  function sizeOf(page) {
    var size = page.getSize();
    return [size.width, size.height];
  }

  async function build(PDFLib, manifest, entries, files, options) {
    var PDFDocument = PDFLib.PDFDocument;
    var StandardFonts = PDFLib.StandardFonts;
    var rgb = PDFLib.rgb;
    var t = manifest.text || {};
    var opts = options || {};
    var doc = await PDFDocument.create();
    var serif = await doc.embedFont(StandardFonts.TimesRoman);
    var bold = await doc.embedFont(StandardFonts.TimesRomanBold);
    var sans = await doc.embedFont(StandardFonts.Helvetica);
    var gray = rgb(0.35, 0.35, 0.35);

    // Erst die Kapitel laden: ihr Format bestimmt die Größe der erzeugten Seiten.
    var loaded = [];
    var size = A5;
    for (var i = 0; i < entries.length; i += 1) {
      var chapterDocs = [];
      for (var j = 0; j < entries[i].chapters.length; j += 1) {
        var chapter = entries[i].chapters[j];
        var bytes = files[chapter.file];
        if (!bytes) { throw new Error('Datei fehlt: ' + chapter.file); }
        var part = await PDFDocument.load(bytes);
        if (!loaded.length && !chapterDocs.length && part.getPageCount()) {
          size = sizeOf(part.getPage(0));
        }
        chapterDocs.push(part);
      }
      loaded.push(chapterDocs);
    }
    var width = size[0];
    var height = size[1];
    var margin = Math.round(width * 0.12);
    var inner = width - 2 * margin;

    // Titelseite mit der Auswahl.
    var title = doc.addPage([width, height]);
    var y = height - margin - 20;
    title.drawText(safe(t.title_page || 'Auswahl'), {x: margin, y: y, size: 26, font: bold});
    y -= 30;
    (entries.length === 1 ? [entries[0].book.title] : [manifest.title || ''])
      .filter(Boolean).forEach(function (line) {
        wrap(line, serif, 15, inner).forEach(function (row) {
          title.drawText(row, {x: margin, y: y, size: 15, font: serif});
          y -= 20;
        });
      });
    y -= 10;
    title.drawText(safe(t.created || ''), {x: margin, y: y, size: 10, font: sans, color: gray});
    title.drawText(safe(opts.date || ''), {x: margin + sans.widthOfTextAtSize(safe(t.created || '') + ' ', 10), y: y, size: 10, font: sans, color: gray});
    y -= 34;
    title.drawText(safe(t.chosen || ''), {x: margin, y: y, size: 13, font: bold});
    y -= 22;
    entries.forEach(function (entry) {
      if (y < margin + 60) { return; }
      wrap(entry.book.title, bold, 11, inner).forEach(function (row) {
        if (y < margin + 40) { return; }
        title.drawText(row, {x: margin, y: y, size: 11, font: bold});
        y -= 15;
      });
      entry.chapters.forEach(function (c) {
        if (y < margin + 40) { return; }
        var label = (t.chapter || 'Kapitel') + ' ' + c.number + ': ' + c.title;
        wrap(label, serif, 10, inner - 12).forEach(function (row) {
          if (y < margin + 40) { return; }
          title.drawText(row, {x: margin + 12, y: y, size: 10, font: serif});
          y -= 13;
        });
      });
      y -= 6;
    });
    title.drawText(safe(manifest.title || ''), {x: margin, y: margin, size: 9, font: sans, color: gray});

    // Je Buch: die Kapitel, danach die Schlussseite mit Lizenz, Quelle und Hinweisen.
    for (var k = 0; k < entries.length; k += 1) {
      var entry = entries[k];
      for (var m = 0; m < loaded[k].length; m += 1) {
        var copied = await doc.copyPages(loaded[k][m], loaded[k][m].getPageIndices());
        copied.forEach(function (page) { doc.addPage(page); });
      }
      var closing = doc.addPage([width, height]);
      var cy = height - margin - 20;
      wrap(entry.book.title, bold, 20, inner).forEach(function (row) {
        closing.drawText(row, {x: margin, y: cy, size: 20, font: bold});
        cy -= 26;
      });
      if (entry.book.author) {
        cy -= 6;
        wrap(entry.book.author, serif, 12, inner).forEach(function (row) {
          closing.drawText(row, {x: margin, y: cy, size: 12, font: serif, color: gray});
          cy -= 16;
        });
      }
      cy -= 24;
      [['license', entry.book.license], ['source', entry.book.source]].forEach(function (pair) {
        if (!pair[1]) { return; }
        cy -= 4;
        wrap(labelled(t[pair[0]] || pair[0], pair[1]), serif, 10, inner).forEach(function (row) {
          closing.drawText(row, {x: margin, y: cy, size: 10, font: serif});
          cy -= 13;
        });
        cy -= 8;
      });
      if (entry.book.notices && entry.book.notices.length) {
        closing.drawText(safe(t.notices || 'Hinweise') + ':', {x: margin, y: cy, size: 11, font: bold});
        cy -= 15;
        entry.book.notices.forEach(function (notice) {
          wrap(notice, serif, 10, inner).forEach(function (row) {
            closing.drawText(row, {x: margin, y: cy, size: 10, font: serif});
            cy -= 13;
          });
          cy -= 4;
        });
      }
    }

    // Durchlaufende Seitenzahl (die Kapitel-PDFs selbst zählen nicht).
    var pages = doc.getPages();
    for (var p = 1; p < pages.length; p += 1) {
      var label = String(p + 1);
      var pw = pages[p].getSize().width;
      pages[p].drawText(label, {x: (pw - sans.widthOfTextAtSize(label, 8)) / 2, y: 18, size: 8, font: sans, color: gray});
    }
    var bytes = await doc.save();
    return {bytes: bytes, pages: pages.length};
  }

  root.GWPDF = {plan: plan, build: build, safe: safe, wrap: wrap, labelled: labelled};

  if (typeof document === 'undefined') { return; }

  function text(id) {
    var node = document.getElementById(id);
    return node ? node.textContent : '';
  }

  document.addEventListener('DOMContentLoaded', function () {
    var button = document.getElementById('gw-pdf-build');
    var status = document.getElementById('gw-pdf-status');
    if (!button || !status) { return; }
    var manifest;
    try {
      manifest = JSON.parse(text('gw-pdf-manifest'));
    } catch (error) {
      status.textContent = String(error);
      return;
    }
    var t = manifest.text || {};
    button.addEventListener('click', async function () {
      var chosen = Array.prototype.slice.call(document.querySelectorAll('input[name="kapitel"]:checked'))
        .map(function (box) { return box.value; });
      var entries = plan(manifest, chosen);
      if (!entries.length) {
        status.textContent = t.nothing || '';
        return;
      }
      button.disabled = true;
      status.textContent = t.merging || '';
      try {
        var files = {};
        for (var i = 0; i < entries.length; i += 1) {
          for (var j = 0; j < entries[i].chapters.length; j += 1) {
            var file = entries[i].chapters[j].file;
            if (files[file]) { continue; }
            var response = await fetch(file);
            if (!response.ok) { throw new Error(file + ': ' + response.status); }
            files[file] = new Uint8Array(await response.arrayBuffer());
          }
        }
        var date = new Date().toISOString().slice(0, 10);
        var result = await build(root.PDFLib, manifest, entries, files, {date: date});
        var blob = new Blob([result.bytes], {type: 'application/pdf'});
        var link = document.createElement('a');
        link.href = URL.createObjectURL(blob);
        link.download = manifest.download || 'auswahl.pdf';
        link.textContent = t.download || 'PDF';
        status.textContent = (t.ready || '{pages}').replace('{pages}', String(result.pages));
        status.appendChild(document.createTextNode(' '));
        status.appendChild(link);
      } catch (error) {
        status.textContent = (t.failed || '{error}').replace('{error}', String(error && error.message ? error.message : error));
      } finally {
        button.disabled = false;
      }
    });
  });
})(typeof window !== 'undefined' ? window : globalThis);
