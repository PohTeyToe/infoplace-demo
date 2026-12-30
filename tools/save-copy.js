// node tools/save-copy.js  ->  refreshes the dated saved copy the page falls back to.
const fs = require('fs'), path = require('path'), Feed = require('../js/feed.js');
(async () => {
  const res = await fetch(Feed.FEED_URL);
  if (!res.ok) throw new Error('Feed answered ' + res.status);
  const json = await res.json();
  const n = Feed.parseFeed(json).length;
  const saved = { savedOn: new Date().toISOString().slice(0, 10), rounds: Feed.trim(json).rounds };
  fs.writeFileSync(path.join(__dirname, '../data/saved-copy.js'),
    '/* Copy of the government feed for when it cannot be reached. Made by tools/save-copy.js */\n' +
    '(function(r,c){if(typeof module!=="undefined"&&module.exports)module.exports=c;else r.SAVED_COPY=c;})(this,' + JSON.stringify(saved) + ');\n');
  console.log(n + ' draws saved, dated ' + saved.savedOn);
})();
