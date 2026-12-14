// X (twitter.com): how to find posts, what to read from each, and the button the chart goes under.
var CalmFilterSite = {
  key: 'x',
  postSelector: "[data-testid='tweet']",
  textSelector: "[data-testid='tweetText']",

  getId: function (item) {
    return item.querySelector('time')?.parentElement.href;
  },

  // What the scorer reads: the post's own text, the post it quotes, who wrote it,
  // the descriptions of its pictures and its link card.
  extract: function (item) {
    var own = '', quoted = '';
    item.querySelectorAll("[data-testid='tweetText']").forEach(function (el) {
      // a quoted post is a clickable block inside the post
      var block = el.closest("[role='link']");
      if (block && block !== item && item.contains(block)) quoted = quoted || el.innerText;
      else own = own || el.innerText;
    });
    var name = item.querySelector("[data-testid='User-Name']");
    var images = [];
    item.querySelectorAll("[data-testid='tweetPhoto'] img[alt]").forEach(function (img) {
      if (img.alt && img.alt !== 'Image') images.push(img.alt);
    });
    var card = item.querySelector("[data-testid='card.wrapper']");
    return {
      author: name ? name.innerText.split('\n').slice(0, 2).join(' ') : '',
      text: own,
      quoted: quoted,
      images: images.join(' | '),
      link: card ? card.innerText.replace(/\n+/g, ' · ') : ''
    };
  },

  // The handle of whoever wrote the post itself (for a repost, the original author;
  // the first name block in a post is its own, a quoted post's comes after it).
  handle: function (item) {
    var name = item.querySelector("[data-testid='User-Name']");
    var m = name && /@([A-Za-z0-9_]+)/.exec(name.innerText);
    return m ? m[1].toLowerCase() : '';
  },

  // The Post button in the side navigation.
  chartAnchor: function () {
    return document.querySelector("[data-testid='SideNav_NewTweet_Button']") ||
           document.querySelector("[href='/settings']");
  }
};
