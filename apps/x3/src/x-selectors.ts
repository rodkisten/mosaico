// Modern DOM markers independently adapted from X Plus compatibility reference:
// https://github.com/NemoKing1210/x-plus/blob/main/src/core/compat/profiles/modern.js
export const X_SELECTORS = {
  modernMarker:
    '[data-engagement-action], [data-slot^="xds-"], header[data-page-header]',
  quoteFrame: '[data-slot="embedded-tweet-frame"], [data-testid="quoteTweet"]',
  postAvatar: "[data-post-avatar]",
  pageHeader: "header[data-page-header]",
  userCell: '[data-testid="UserCell"], [data-who-to-follow]',
  postText: '[data-testid="tweetText"], [dir="auto"].whitespace-pre-wrap',
  engagement: "[data-engagement-action]",
  timelineCell: 'li[data-index], [data-testid="cellInnerDiv"]',
  primaryColumn:
    '[data-testid="primaryColumn"], main:not(:has([data-testid="primaryColumn"]))',
  tweet: 'article, [role="article"], [data-testid="tweet"]',
  tweetPermalink: 'a[href*="/status/"]',
  profileName: '[data-testid="UserName"]',
  profileActions: '[data-testid="userActions"]',
  profileFollow: '[data-testid$="-follow"], [data-testid$="-unfollow"]',
  profileDescription: '[data-testid="UserDescription"]',
  repost:
    '[data-testid="retweet"], button.x-engagement-button[aria-label$=". Repost"][aria-pressed="false"], [data-engagement-action="retweet"] button[aria-pressed="false"]',
  undoRepost:
    '[data-testid="unretweet"], button.x-engagement-button[aria-label$=". Repostado"][aria-pressed="true"], [data-engagement-action="retweet"] button[aria-pressed="true"]',
  confirmRepost: '[data-testid="retweetConfirm"]',
  confirmUndoRepost: '[data-testid="unretweetConfirm"]',
  like: '[data-testid="like"], [data-engagement-action="like"] button[aria-pressed="false"]',
  unlike:
    '[data-testid="unlike"], [data-engagement-action="like"] button[aria-pressed="true"]',
  menu: '[role="menu"], [data-testid="Dropdown"], [data-slot="xds-menu-content"]',
} as const;
