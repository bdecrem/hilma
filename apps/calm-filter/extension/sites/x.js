// X (x.com, twitter.com): how to find posts, what to read from each, and where the extension's
// lines go. Read from x.com/home on 2026-12-18: posts are plain <article role="none"> elements,
// their parts marked by id suffixes (-author, -time, -text, -attachments); a quoted post is a
// [data-slot="embedded-tweet-frame"]. The older data-testid markup is kept as a second try.
var CalmFilterSite = (function () {
  var QUOTE = "[data-slot='embedded-tweet-frame'], [data-testid='quoteTweet']";

  // the first match in the post that is not inside the post it quotes
  function own(item, selector) {
    var all = item.querySelectorAll(selector);
    for (var i = 0; i < all.length; i++) {
      var q = all[i].closest(QUOTE);
      if (!q || !item.contains(q)) return all[i];
    }
    return null;
  }
  function quote(item) {
    var q = item.querySelector(QUOTE);
    return q && item.contains(q) ? q : null;
  }
  function timeLink(item) {
    return own(item, "a[id$='-time']") ||
           own(item, 'a time')?.closest('a') || null;
  }

  return {
    key: 'x',
    postSelector: "article, [data-testid='tweet']",

    // the post's /status/ address, which is the same in every tab and after a reload
    getId: function (item) {
      var a = timeLink(item);
      var href = a && a.getAttribute('href');
      if (!href || href.indexOf('/status/') === -1) return '';
      return href.replace(/^https?:\/\/[^/]+/, '').replace(/[?#].*$/, '');
    },

    textEl: function (item) {
      return own(item, "[id$='-text']") || own(item, "[data-testid='tweetText']");
    },

    // what the scorer reads: the post's own text, the post it quotes, who wrote it,
    // the descriptions of its pictures and its link card
    extract: function (item) {
      var text = this.textEl(item);
      var q = quote(item);
      var quoted = '';
      if (q) {
        var qt = q.querySelector("[id$='-text'], [data-testid='tweetText']");
        quoted = (qt || q).innerText || '';
      }
      var author = own(item, "[id$='-author']") || own(item, "[data-testid='User-Name']");
      var images = [];
      item.querySelectorAll('img[alt]').forEach(function (img) {
        var alt = img.alt || '';
        if (!alt || alt === 'Image' || alt.charAt(0) === '@') return;   // avatars have "@handle"
        if (q && q.contains(img)) return;
        images.push(alt);
      });
      var card = own(item, "[id$='-attachments'] a[href^='http']:not([href*='x.com']):not([href*='twitter.com'])") ||
                 own(item, "[data-testid='card.wrapper']");
      return {
        author: author ? author.innerText.split('\n').slice(0, 2).join(' ') : '',
        text: text ? text.innerText : '',
        quoted: quoted,
        images: images.join(' | '),
        link: card ? (card.innerText || card.getAttribute('href') || '').replace(/\n+/g, ' · ') : ''
      };
    },

    // the handle of whoever wrote the post itself, never the quoted one
    handle: function (item) {
      var author = own(item, "[id$='-author']") || own(item, "[data-testid='User-Name']");
      var m = author && /@([A-Za-z0-9_]+)/.exec(author.innerText);
      if (m) return m[1].toLowerCase();
      var id = this.getId(item);
      m = /^\/([A-Za-z0-9_]+)\/status\//.exec(id || '');
      return m ? m[1].toLowerCase() : '';
    },

    // the post as a link, author, text and time, for the claim check
    describe: function (item) {
      var post = this.extract(item);
      var a = timeLink(item);
      var t = a && a.querySelector('time');
      return {
        url: 'https://x.com' + this.getId(item),
        author: '@' + this.handle(item),
        text: post.text,
        quoted: post.quoted,
        time: (t && t.getAttribute('datetime')) || (a ? a.innerText : '')
      };
    },

    // the row of Reply / Repost / Like buttons: the claim line goes just above it
    actionsEl: function (item) {
      var reply = own(item, "button[aria-label$='. Reply'], button[aria-label$='Reply'], [data-testid='reply']");
      return reply;
    },

    // the color X uses for the handle and time (secondary text), in the current theme
    subEl: function (item) {
      return timeLink(item);
    },

    // the folded line sits where the post's text column starts: X's 16px gutters
    rowPad: '12px 16px'
  };
})();
