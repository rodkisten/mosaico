export const ARTICLE_FIELD_TOGGLES = {
  withArticleRichContentState: true,
  withArticlePlainText: false,
  withArticleSummaryText: true,
  withArticleVoiceOver: true,
  withGrokAnalyze: false,
  withDisallowedReplyControls: false,
};

export const GQL_FEATURES = {
  articles_preview_enabled: true,
  c9s_tweet_anatomy_moderator_badge_enabled: true,
  communities_web_enable_tweet_community_results_fetch: true,
  creator_subscriptions_quote_tweet_preview_enabled: false,
  creator_subscriptions_tweet_preview_api_enabled: true,
  freedom_of_speech_not_reach_fetch_enabled: true,
  graphql_is_translatable_rweb_tweet_is_translatable_enabled: true,
  longform_notetweets_consumption_enabled: true,
  longform_notetweets_inline_media_enabled: true,
  longform_notetweets_rich_text_read_enabled: true,
  responsive_web_edit_tweet_api_enabled: true,
  responsive_web_enhance_cards_enabled: false,
  responsive_web_graphql_exclude_directive_enabled: true,
  responsive_web_graphql_skip_user_profile_image_extensions_enabled: false,
  responsive_web_grok_community_note_auto_translation_is_enabled: false,
  responsive_web_graphql_timeline_navigation_enabled: true,
  responsive_web_grok_imagine_annotation_enabled: false,
  responsive_web_media_download_video_enabled: false,
  responsive_web_profile_redirect_enabled: true,
  responsive_web_twitter_article_tweet_consumption_enabled: true,
  rweb_tipjar_consumption_enabled: true,
  rweb_video_timestamps_enabled: true,
  standardized_nudges_misinfo: true,
  tweet_awards_web_tipping_enabled: false,
  tweet_with_visibility_results_prefer_gql_limited_actions_policy_enabled: true,
  tweet_with_visibility_results_prefer_gql_media_interstitial_enabled: false,
  tweetypie_unmention_optimization_enabled: true,
  verified_phone_label_enabled: false,
  view_counts_everywhere_api_enabled: true,
  responsive_web_grok_analyze_button_fetch_trends_enabled: false,
  premium_content_api_read_enabled: false,
  profile_label_improvements_pcf_label_in_post_enabled: false,
  responsive_web_grok_share_attachment_enabled: false,
  responsive_web_grok_analyze_post_followups_enabled: false,
  responsive_web_grok_image_annotation_enabled: false,
  responsive_web_grok_analysis_button_from_backend: false,
  responsive_web_jetfuel_frame: false,
  rweb_video_screen_enabled: true,
  responsive_web_grok_show_grok_translated_post: true,
};

/** Feature flags used by the original RodX user lookup. */
export const USER_PROFILE_FEATURES = {
  highlights_tweets_tab_ui_enabled: true,
  hidden_profile_likes_enabled: true,
  creator_subscriptions_tweet_preview_api_enabled: true,
  hidden_profile_subscriptions_enabled: true,
  subscriptions_verification_info_verified_since_enabled: true,
  subscriptions_verification_info_is_identity_verified_enabled: false,
  responsive_web_twitter_article_notes_tab_enabled: false,
  subscriptions_feature_can_gift_premium: false,
  profile_label_improvements_pcf_label_in_post_enabled: false,
} as const;

/** Documentation only. Historical names and candidates are not live-verified.
 * Runtime discovery must supply current IDs and feature switches.
 */
export const LIKES_RELAY_FLAGS = {
  __relay_internal__pv__xclientsfeaturesappviewerisloggedinrelayprovider: true,
  __relay_internal__pv__replydownvoteenabledrelayprovider: false,
  __relay_internal__pv__brandpartnerlabelenabledrelayprovider: false,
  __relay_internal__pv__brandpartnerreviewenabledrelayprovider: false,
  __relay_internal__pv__composerv2enabledrelayprovider: false,
  __relay_internal__pv__timelineuserbioautotranslationrelayprovider: true,
} as const;

export const GRAPHQL_OPERATIONS = {
  listsManagementQuery: {
    enabled: true,
    method: "GET",
    variables: "count, cursor, Relay flags",
    liveVerified: true,
  },
  listMembersQuery: {
    enabled: true,
    method: "GET",
    variables: "listId, count, cursor, Relay flags",
    liveVerified: true,
  },

  ListsManagementPageTimeline: {
    enabled: true,
    method: "GET",
    variables: "count, cursor",
    liveVerified: false,
  },
  ListMembers: {
    enabled: true,
    method: "GET",
    variables: "listId, count, cursor",
    liveVerified: false,
  },
  ListMemberAdd: {
    enabled: true,
    method: "POST",
    variables: "listId, userId",
    liveVerified: true,
  },
  setListMembershipRemoveMutation: {
    enabled: true,
    method: "POST",
    variables: "listId, userId",
    liveVerified: true,
  },
  listAddMemberSlotQuery: {
    enabled: true,
    method: "GET",
    variables: "cursor, userId, viewerId, Relay flags",
    liveVerified: true,
  },
  ListAddMember: {
    enabled: true,
    method: "POST",
    variables: "listId, userId",
    liveVerified: false,
  },
  UserByScreenName: {
    enabled: true,
    method: "GET",
    variables: "screenName, withIdentity, Relay flags",
    liveVerified: true,
  },
  AboutAccountQuery: {
    enabled: false,
    method: "UNKNOWN",
    variables: null,
    liveVerified: false,
  },
  BlueVerifiedFollowers: {
    enabled: false,
    method: "UNKNOWN",
    variables: null,
    liveVerified: false,
  },
  likesQuery: {
    enabled: true,
    method: "GET",
    variables: "userId, count, cursor, Relay flags",
    liveVerified: true,
  },
  Likes: {
    enabled: false,
    method: "GET",
    variables: "userId, count, cursor",
    liveVerified: false,
  },
  Bookmarks: {
    enabled: false,
    method: "UNKNOWN",
    variables: null,
    liveVerified: false,
  },
  CommunityQuery: {
    enabled: false,
    method: "UNKNOWN",
    variables: null,
    liveVerified: false,
  },
  CommunityTweetsTimeline: {
    enabled: false,
    method: "UNKNOWN",
    variables: null,
    liveVerified: false,
  },
  Followers: {
    enabled: false,
    method: "UNKNOWN",
    variables: null,
    liveVerified: false,
  },
  Following: {
    enabled: false,
    method: "UNKNOWN",
    variables: null,
    liveVerified: false,
  },
  GenericTimelineById: {
    enabled: false,
    method: "UNKNOWN",
    variables: null,
    liveVerified: false,
  },
  ListLatestTweetsTimeline: {
    enabled: false,
    method: "UNKNOWN",
    variables: null,
    liveVerified: false,
  },
  Retweeters: {
    enabled: false,
    method: "UNKNOWN",
    variables: null,
    liveVerified: false,
  },
  SearchTimeline: {
    enabled: false,
    method: "UNKNOWN",
    variables: null,
    liveVerified: false,
  },
  TweetDetail: {
    enabled: false,
    method: "UNKNOWN",
    variables: null,
    liveVerified: false,
  },
  UserByRestId: {
    enabled: false,
    method: "UNKNOWN",
    variables: null,
    liveVerified: false,
  },
  UserCreatorSubscriptions: {
    enabled: false,
    method: "UNKNOWN",
    variables: null,
    liveVerified: false,
  },
  UserMedia: {
    enabled: false,
    method: "UNKNOWN",
    variables: null,
    liveVerified: false,
  },
  UserTweets: {
    enabled: false,
    method: "UNKNOWN",
    variables: null,
    liveVerified: false,
  },
  UserTweetsAndReplies: {
    enabled: false,
    method: "UNKNOWN",
    variables: null,
    liveVerified: false,
  },
  UsersByRestIds: {
    enabled: false,
    method: "UNKNOWN",
    variables: null,
    liveVerified: false,
  },
  membersSliceTimeline_Query: {
    enabled: false,
    method: "UNKNOWN",
    variables: null,
    liveVerified: false,
  },
  moderatorsSliceTimeline_Query: {
    enabled: false,
    method: "UNKNOWN",
    variables: null,
    liveVerified: false,
  },
  ListByRestId: {
    enabled: false,
    method: "UNKNOWN",
    variables: null,
    liveVerified: false,
  },
  ListMemberships: {
    enabled: false,
    method: "UNKNOWN",
    variables: null,
    liveVerified: false,
  },
  ListRemoveMember: {
    enabled: false,
    method: "UNKNOWN",
    variables: null,
    liveVerified: false,
  },
  CreateList: {
    enabled: false,
    method: "UNKNOWN",
    variables: null,
    liveVerified: false,
  },
  UpdateList: {
    enabled: false,
    method: "UNKNOWN",
    variables: null,
    liveVerified: false,
  },
  DeleteList: {
    enabled: false,
    method: "UNKNOWN",
    variables: null,
    liveVerified: false,
  },
  HomeTimeline: {
    enabled: false,
    method: "UNKNOWN",
    variables: null,
    liveVerified: false,
  },
  HomeLatestTimeline: {
    enabled: false,
    method: "UNKNOWN",
    variables: null,
    liveVerified: false,
  },
  CreateRetweet: {
    enabled: true,
    method: "POST",
    variables: "tweetId, engagementRequest",
    liveVerified: true,
  },
  retweetButtonUnretweetMutation: {
    enabled: true,
    method: "POST",
    variables: "tweetId",
    liveVerified: true,
  },
  DeleteRetweet: {
    enabled: false,
    method: "UNKNOWN",
    variables: null,
    liveVerified: false,
  },
  FavoriteTweet: {
    enabled: false,
    method: "UNKNOWN",
    variables: null,
    liveVerified: false,
  },
  UnfavoriteTweet: {
    enabled: false,
    method: "UNKNOWN",
    variables: null,
    liveVerified: false,
  },
  CreateBookmark: {
    enabled: false,
    method: "UNKNOWN",
    variables: null,
    liveVerified: false,
  },
  DeleteBookmark: {
    enabled: false,
    method: "UNKNOWN",
    variables: null,
    liveVerified: false,
  },
  CreateTweet: {
    enabled: false,
    method: "UNKNOWN",
    variables: null,
    liveVerified: false,
  },
  DeleteTweet: {
    enabled: false,
    method: "UNKNOWN",
    variables: null,
    liveVerified: false,
  },
} as const;

export function isEnabledOperation(name: string, method: string): boolean {
  if (!Object.prototype.hasOwnProperty.call(GRAPHQL_OPERATIONS, name))
    return false;
  const op = GRAPHQL_OPERATIONS[name as keyof typeof GRAPHQL_OPERATIONS];
  return op.enabled && op.method === method;
}

// Native Relay contract observed on 2026-12-15.
// Versioned native captures provide read-only fallback IDs.
export const RELAY_LIST_VARIABLES = {
  __relay_internal__pv__brandpartnerlabelenabledrelayprovider: false,
  __relay_internal__pv__xclientsfeaturestweetcomponentsmediavideochaptersfetchenabledrelayprovider: false,
  __relay_internal__pv__xclientsfeaturestweetcomponentssupplementaryframeenabledrelayprovider: false,
  count: 20,
  __relay_internal__pv__xclientsfeaturesappviewerisloggedinrelayprovider: true,
  __relay_internal__pv__replydownvoteenabledrelayprovider: false,
  __relay_internal__pv__xclientsfeaturestweetcomponentspostctapostctafetchenabledrelayprovider: false,
  __relay_internal__pv__xclientsfeaturestweetcomponentsgrokanalyzepostrelayprovider: true,
  __relay_internal__pv__xclientsfeaturestranslationgroktranslatedpostenabledrelayprovider: true,
  __relay_internal__pv__xclientsfeaturestranslationnoteautotranslationenabledrelayprovider: true,
  __relay_internal__pv__composerv2enabledrelayprovider: false,
  __relay_internal__pv__xclientsfeaturestweetliveeventpostcontextliveeventpostcontextenabledrelayprovider: true,
  __relay_internal__pv__xclientsfeaturestweetsportspostcontextenabledrelayprovider: true,
  __relay_internal__pv__timelineuserbioautotranslationrelayprovider: true,
} as const;

// Native traffic capture: 2026-12-17. HTTP 200 is not semantic verification.
export const CAPTURED_OPERATIONS = [
  {
    operation: "earlyActiveUserRequestQuery",
    queryId: "eF_trhdiASWp7e54EDSldQ",
    method: "GET",
    endpoint:
      "https://api.x.com/graphql/eF_trhdiASWp7e54EDSldQ/earlyActiveUserRequestQuery",
    httpStatus: 200,
    verified: true,
    responseKeys: ["user_type"],
  },
  {
    operation: "HomeLatestTimelineQuery",
    queryId: "kdI59z-INjWEgGHE8AbsmQ",
    method: "POST",
    endpoint:
      "https://api.x.com/graphql/kdI59z-INjWEgGHE8AbsmQ/HomeLatestTimelineQuery",
    httpStatus: 200,
    verified: false,
  },
  {
    operation: "usePremiumPaywallOnLoadMutation",
    queryId: "r9rnGJU8tm-ScpuvCr7cLw",
    method: "POST",
    endpoint:
      "https://api.x.com/graphql/r9rnGJU8tm-ScpuvCr7cLw/usePremiumPaywallOnLoadMutation",
    httpStatus: 200,
    verified: false,
  },
  {
    operation: "fetchNotificationBadgeCountsQuery",
    queryId: "44jSdcLLVhIoTe3bkLZ_zA",
    method: "GET",
    endpoint:
      "https://api.x.com/graphql/44jSdcLLVhIoTe3bkLZ_zA/fetchNotificationBadgeCountsQuery",
    httpStatus: 200,
    verified: true,
    responseKeys: ["viewer_v2"],
  },
  {
    operation: "grokTabEducationQuery",
    queryId: "4fWOBmgRzCRVRSQqYTtB0Q",
    method: "GET",
    endpoint:
      "https://api.x.com/graphql/4fWOBmgRzCRVRSQqYTtB0Q/grokTabEducationQuery",
    httpStatus: 200,
    verified: true,
    responseKeys: ["viewer"],
  },
  {
    operation: "threadCarouselUsersQuery",
    queryId: "fXag2xrkNoq3B4oHh5mmDw",
    method: "GET",
    endpoint:
      "https://api.x.com/graphql/fXag2xrkNoq3B4oHh5mmDw/threadCarouselUsersQuery",
    httpStatus: 200,
    verified: false,
  },
  {
    operation: "videoPreferencesQuery",
    queryId: "L01JfkMNREhjO68QT8uhkA",
    method: "GET",
    endpoint:
      "https://api.x.com/graphql/L01JfkMNREhjO68QT8uhkA/videoPreferencesQuery",
    httpStatus: 200,
    verified: true,
  },
  {
    operation: "AudienceMenuCommunitiesQuery",
    queryId: "LN1_2kNl4elvVxLqEERgFw",
    method: "GET",
    endpoint:
      "https://api.x.com/graphql/LN1_2kNl4elvVxLqEERgFw/AudienceMenuCommunitiesQuery",
    httpStatus: 200,
    verified: false,
  },
  {
    operation: "listsManagementQuery",
    queryId: "b5DV8DEHlkz-KOmubFI9zA",
    method: "GET",
    endpoint:
      "https://api.x.com/graphql/b5DV8DEHlkz-KOmubFI9zA/listsManagementQuery",
    httpStatus: 200,
    verified: true,
    responseKeys: ["viewer_v2"],
  },
  {
    operation: "UserByScreenName",
    queryId: "zV0Dg3IJsSZwNMPbNX_EEw",
    method: "GET",
    endpoint:
      "https://api.x.com/graphql/zV0Dg3IJsSZwNMPbNX_EEw/UserByScreenName",
    httpStatus: 200,
    verified: true,
    responseKeys: ["user_result_by_screen_name"],
  },
  {
    operation: "genericTimelineQuery",
    queryId: "Z5myaHGtvpUkPtkeqgeDMg",
    method: "GET",
    endpoint:
      "https://api.x.com/graphql/Z5myaHGtvpUkPtkeqgeDMg/genericTimelineQuery",
    httpStatus: 200,
    verified: false,
  },
  {
    operation: "useReportNotificationsSeenMutation",
    queryId: "qjVBYvf1WsIVu0SsR3jW_Q",
    method: "POST",
    endpoint:
      "https://api.x.com/graphql/qjVBYvf1WsIVu0SsR3jW_Q/useReportNotificationsSeenMutation",
    httpStatus: 200,
    verified: false,
  },
  {
    operation: "NotificationsTimeline",
    queryId: "a0mvFySD3-SneXZm-1XSFw",
    method: "GET",
    endpoint:
      "https://api.x.com/graphql/a0mvFySD3-SneXZm-1XSFw/NotificationsTimeline",
    httpStatus: 200,
    verified: false,
  },
  {
    operation: "listMembersQuery",
    queryId: "LV-P4igJg0ku-ViJNdYs4w",
    method: "GET",
    endpoint:
      "https://api.x.com/graphql/LV-P4igJg0ku-ViJNdYs4w/listMembersQuery",
    httpStatus: 200,
    verified: true,
    responseKeys: ["list_by_rest_id_v2"],
  },
  {
    operation: "CreateRetweet",
    queryId: "lBRHQaQKWQwF0eaGzH209w",
    method: "POST",
    endpoint: "https://api.x.com/graphql/lBRHQaQKWQwF0eaGzH209w/CreateRetweet",
    httpStatus: 200,
    verified: true,
    responseKeys: ["create_retweet"],
    variables: { tweetId: "string", engagementRequest: "null" },
  },
  {
    operation: "retweetButtonUnretweetMutation",
    queryId: "TSIYEnua4u_yleM5nrWzFw",
    method: "POST",
    endpoint:
      "https://api.x.com/graphql/TSIYEnua4u_yleM5nrWzFw/retweetButtonUnretweetMutation",
    httpStatus: 200,
    verified: true,
    responseKeys: ["unretweet"],
    variables: { tweetId: "string" },
  },
  {
    operation: "likesQuery",
    queryId: "kwtmtpE14sVcfYti69Je8g",
    method: "GET",
    endpoint: "https://api.x.com/graphql/kwtmtpE14sVcfYti69Je8g/likesQuery",
    httpStatus: 200,
    verified: true,
    responseKeys: ["user_result_by_rest_id"],
  },
  {
    operation: "listAddMemberSlotQuery",
    queryId: "A9WXROV0UBWMlML52cjPsw",
    method: "GET",
    endpoint:
      "https://api.x.com/graphql/A9WXROV0UBWMlML52cjPsw/listAddMemberSlotQuery",
    httpStatus: 200,
    verified: true,
    responseKeys: ["user_result_by_rest_id"],
  },
  {
    operation: "ListMemberAdd",
    queryId: "1ImNJfOJfeJO38c5zFAHAw",
    method: "POST",
    endpoint: "https://api.x.com/graphql/1ImNJfOJfeJO38c5zFAHAw/ListMemberAdd",
    httpStatus: 200,
    verified: true,
    responseKeys: ["list_member_add_v4"],
  },
  {
    operation: "setListMembershipRemoveMutation",
    queryId: "yI4F-0PJwTaQ6tTZp4_Ihg",
    method: "POST",
    endpoint:
      "https://api.x.com/graphql/yI4F-0PJwTaQ6tTZp4_Ihg/setListMembershipRemoveMutation",
    httpStatus: 200,
    verified: true,
    responseKeys: ["list_member_remove_v3"],
  },
] as const;
