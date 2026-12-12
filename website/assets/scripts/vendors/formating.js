(function () {
  function render(text, short) {
    if (!window.OWDescriptionCodec) return '';
    return window.OWDescriptionCodec.toHtml(text, short);
  }

  window.Formating = {
    syntax2HTML: function (text, short) {
      return render(text, !!short);
    },
    renderInto: function (element, text, short) {
      if (!element) return '';
      const html = render(text, !!short);
      element.classList.add('ow-description-content');
      element.innerHTML = html;
      return html;
    },
    highlightSearch: function (element, searchQuery, articleText) {
      if (!element) return;
      const text = String(articleText ?? '');
      const query = String(searchQuery ?? '').trim();
      element.textContent = '';
      if (!query) {
        element.textContent = text;
        return;
      }
      const literal = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      const regex = new RegExp(literal, 'gi');
      let end = 0;
      for (const match of text.matchAll(regex)) {
        element.appendChild(document.createTextNode(text.slice(end, match.index)));
        const highlight = document.createElement('span');
        highlight.classList.add('result-search');
        highlight.textContent = match[0];
        element.appendChild(highlight);
        end = match.index + match[0].length;
      }
      element.appendChild(document.createTextNode(text.slice(end)));
    },
  };
})();
