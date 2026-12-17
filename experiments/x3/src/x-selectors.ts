export const X_SELECTORS = {
  primaryColumn: '[data-testid="primaryColumn"]',
  tweet: 'article, [role="article"], [data-testid="tweet"]',
  tweetPermalink: 'a[href*="/status/"]',
  profileName: '[data-testid="UserName"]',
  profileActions: '[data-testid="userActions"]',
  profileFollow: '[data-testid$="-follow"], [data-testid$="-unfollow"]',
  profileDescription: '[data-testid="UserDescription"]',
  repost:
    '[data-testid="retweet"], button.x-engagement-button[aria-label$=". Repost"][aria-pressed="false"]',
  undoRepost:
    '[data-testid="unretweet"], button.x-engagement-button[aria-label$=". Repostado"][aria-pressed="true"]',
  confirmRepost: '[data-testid="retweetConfirm"]',
  confirmUndoRepost: '[data-testid="unretweetConfirm"]',
  like: '[data-testid="like"]',
  unlike: '[data-testid="unlike"]',
  menu: '[role="menu"], [data-testid="Dropdown"]',
} as const;
