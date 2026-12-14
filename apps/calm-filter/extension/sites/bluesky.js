// Bluesky (bsky.app): how to find posts, what to read from each, and the button the chart goes under.
var CalmFilterSite = {
  key: 'bluesky',
  postSelector: "[data-testid^='feedItem-by-']",
  textSelector: "[data-testid='postText']",

  // The post's own link, e.g. /profile/name.bsky.social/post/3abc...
  getId: function (item) {
    return item.querySelector("a[href*='/post/']")?.getAttribute('href');
  },

  // What the scorer reads: the post's own text, the post it quotes, who wrote it
  // and the descriptions of its pictures.
  extract: function (item) {
    var texts = item.querySelectorAll("[data-testid='postText']");
    var images = [];
    item.querySelectorAll('img[alt]').forEach(function (img) {
      if (img.alt && img.alt.length > 20) images.push(img.alt);   // short ones are avatars and icons
    });
    return {
      author: (item.getAttribute('data-testid') || '').replace('feedItem-by-', '@'),
      text: texts[0] ? texts[0].innerText : '',
      quoted: texts[1] ? texts[1].innerText : '',
      images: images.join(' | '),
      link: ''
    };
  },

  // The handle of whoever wrote the post itself, e.g. name.bsky.social.
  handle: function (item) {
    return (item.getAttribute('data-testid') || '').replace('feedItem-by-', '').toLowerCase();
  },

  // The New post button in the left navigation.
  chartAnchor: function () {
    return document.querySelector("[aria-label='New post']") ||
           document.querySelector("a[href='/settings']");
  }
};
