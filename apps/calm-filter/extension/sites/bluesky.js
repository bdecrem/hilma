// Bluesky (bsky.app): how to find posts, what to read from each, and where the extension's lines go.
var CalmFilterSite = {
  key: 'bluesky',
  postSelector: "[data-testid^='feedItem-by-']",

  // the post's own link, e.g. /profile/name.bsky.social/post/3abc...
  getId: function (item) {
    return item.querySelector("a[href*='/post/']")?.getAttribute('href') || '';
  },

  textEl: function (item) {
    return item.querySelector("[data-testid='postText']");
  },

  // what the scorer reads: the post's own text, the post it quotes, who wrote it
  // and the descriptions of its pictures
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

  // the handle of whoever wrote the post itself, e.g. name.bsky.social
  handle: function (item) {
    return (item.getAttribute('data-testid') || '').replace('feedItem-by-', '').toLowerCase();
  },

  describe: function (item) {
    var post = this.extract(item);
    var time = item.querySelector("a[href*='/post/'][aria-label]");
    return {
      url: 'https://bsky.app' + this.getId(item),
      author: '@' + this.handle(item),
      text: post.text,
      quoted: post.quoted,
      time: time ? time.getAttribute('aria-label') : ''
    };
  },

  actionsEl: function (item) {
    return item.querySelector("[data-testid='replyBtn']");
  },

  // the time link carries Bluesky's secondary text color
  subEl: function (item) {
    return item.querySelector("a[href*='/post/'][aria-label]");
  },

  // Bluesky's post: 10px left of the avatar, 15px right
  rowPad: '12px 15px 12px 10px'
};
