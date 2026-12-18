import { AccountsPool } from "./accounts_pool.mjs";
import { logger, setLogLevel } from "./logger.mjs";
import {
  parseAbout,
  parseCommunityByResponse,
  parseTrends,
  parseTweet,
  parseTweets,
  parseUserByResponse,
  parseUsers,
  parseUsersByIds,
} from "./models.mjs";
import { QueueClient } from "./queue_client.mjs";
import { encodeParams, findObj, getByPath } from "./utils.mjs";

// GraphQL operation IDs used by this module.
// GQL_OPS_CODEGEN
export const GQL_OPS = {
  AboutAccountQuery: "TzOG2twZEfhr9KmClvVVqA/AboutAccountQuery",
  BlueVerifiedFollowers: "HP_mH6gi0qyrYpnRxVovew/BlueVerifiedFollowers",
  Bookmarks: "fjf5b5Lu82lYMSBRhppK2g/Bookmarks",
  CommunityQuery: "-ElI1vg3dYbttVMhBhGdLw/CommunityQuery",
  CommunityTweetsTimeline: "bKYFeT4aNUQDMHx4gyXIoQ/CommunityTweetsTimeline",
  Followers: "Xe3y9_ndZ9-RtWz8zd_wpg/Followers",
  Following: "eDqlbOS46zda8jDT8dEQ_Q/Following",
  GenericTimelineById: "UToImY30uYcerTaw8gu21w/GenericTimelineById",
  ListLatestTweetsTimeline: "UMc_lPEeKz_WiKSY8ZT7yw/ListLatestTweetsTimeline",
  ListMembers: "vgA6FHTOKJQ1rJ7iiHc0xw/ListMembers",
  Retweeters: "VzgCyBwfqzAvPjK2E4U2vA/Retweeters",
  SearchTimeline: "vLHjqbDv7TPFMBkIIO1nOA/SearchTimeline",
  TweetDetail: "dQDdKtt882nl-Km98FJGSQ/TweetDetail",
  UserByRestId: "mxaYWwt52eAb6OAzYHMVzg/UserByRestId",
  UserByScreenName: "AMIBMjtxEEATh4z8V9GtRg/UserByScreenName",
  UserCreatorSubscriptions: "mdZ9ngiV6niOd2neFHNDSA/UserCreatorSubscriptions",
  UserMedia: "iTSlWbsmD00dAE7Sk9xvIw/UserMedia",
  UserTweets: "D6z-FJI2pKuwEeYYxVIGbg/UserTweets",
  UserTweetsAndReplies: "FmuxExUC21Xn_C2NwtX5sQ/UserTweetsAndReplies",
  UsersByRestIds: "ubfbnAM4qTlMTOYleYhXSg/UsersByRestIds",
  membersSliceTimeline_Query:
    "woAp_YdzAdqnWDrqLTNpAw/membersSliceTimeline_Query",
  moderatorsSliceTimeline_Query:
    "0oYT9GRiWUhrz5xoqFE9uw/moderatorsSliceTimeline_Query",
};
// GQL_OPS_CODEGEN

export const GQL_URL = "https://x.com/i/api/graphql";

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

const TREND_IDS = {
  trending: "VGltZWxpbmU6DAC2CwABAAAACHRyZW5kaW5nAAA=",
  news: "VGltZWxpbmU6DAC2CwABAAAABG5ld3MAAA==",
  sport: "VGltZWxpbmU6DAC2CwABAAAABnNwb3J0cwAA",
  entertainment: "VGltZWxpbmU6DAC2CwABAAAADWVudGVydGFpbm1lbnQAAA==",
};

const USER_PROFILE_FEATURES = {
  highlights_tweets_tab_ui_enabled: true,
  hidden_profile_likes_enabled: true,
  creator_subscriptions_tweet_preview_api_enabled: true,
  hidden_profile_subscriptions_enabled: true,
  subscriptions_verification_info_verified_since_enabled: true,
  subscriptions_verification_info_is_identity_verified_enabled: false,
  responsive_web_twitter_article_notes_tab_enabled: false,
  subscriptions_feature_can_gift_premium: false,
  profile_label_improvements_pcf_label_in_post_enabled: false,
};

/**
 * Deduplica itens entre páginas adjacentes e tweets fixados sem crescer infinitamente.
 */
async function* parsedPages(
  rawPages,
  parser,
  { limit = -1, accept = null } = {},
) {
  let firstIds = new Set();
  const recentIds = []; // janela deslizante de no máximo 10 páginas
  let count = 0;
  let duplicatePages = 0;

  try {
    for await (const rep of rawPages) {
      const seenIds = new Set(firstIds);
      for (const windowSet of recentIds) {
        for (const id of windowSet) {
          seenIds.add(id);
        }
      }

      const pageIds = new Set();
      for await (const item of parser(rep, { seenIds, accept })) {
        pageIds.add(item.id);
        count++;
        yield item;

        if (limit > 0 && count >= limit) {
          return;
        }
      }

      if (firstIds.size > 0) {
        recentIds.push(pageIds);
        if (recentIds.length > 10) {
          recentIds.shift();
        }
      } else {
        firstIds = pageIds;
      }

      duplicatePages = pageIds.size > 0 ? 0 : duplicatePages + 1;
      if (duplicatePages >= 3) {
        logger.warning("Stopping after 3 pages without new parsed items");
        return;
      }
    }
  } finally {
    await rawPages.return?.();
  }
}

export class API {
  #pool;
  #proxy;
  #debug;

  constructor({
    pool = null,
    debug = false,
    proxy = null,
    raiseWhenNoAccount = false,
    waitTimeout = null,
    waitInterval = 5.0,
  } = {}) {
    if (pool instanceof AccountsPool) {
      this.#pool = pool;
    } else {
      this.#pool = new AccountsPool({
        ...(typeof pool === "string" ? { dbFile: pool } : {}),
        raiseWhenNoAccount,
        waitTimeout,
        waitInterval,
      });
    }

    this.#proxy = proxy;
    this.#debug = debug;
    if (this.#debug) {
      setLogLevel("DEBUG");
    }
  }

  get pool() {
    return this.#pool;
  }

  // --- Helpers Internos de Paginação e GraphQL ---

  #checkPaginationEnd(rep, res, cursor, count, limit) {
    const newCount = res.length;
    const newTotal = count + newCount;
    const hasResults = newCount > 0;
    const hasCursor = cursor !== null;
    const reachedLimit = limit > 0 && newTotal >= limit;

    return {
      response: hasResults ? rep : null,
      total: newTotal,
      active: hasCursor && !reachedLimit,
    };
  }

  #isStalled(queue, entries, cursor, seen) {
    const keys = cursor !== null ? [`cursor:${cursor}`] : [];

    if (queue === "SearchTimeline") {
      const entryIds = entries
        .filter((x) => x && typeof x === "object" && x.entryId != null)
        .map((x) => String(x.entryId));

      if (entryIds.length > 0) {
        keys.push(`entries:${entryIds.join(",")}`);
      }
    }

    if (keys.some((k) => seen.has(k))) {
      return true;
    }

    seen.clear();
    for (const k of keys) {
      seen.add(k);
    }
    return false;
  }

  #getCursor(obj, cursorType = "Bottom") {
    const cur = findObj(obj, (x) => x?.cursorType === cursorType);
    const value = cur ? cur.value : getByPath(obj, "next_cursor");
    return typeof value === "string" ? value : null;
  }

  #extractEntries(obj) {
    const els =
      getByPath(obj, "entries") ?? getByPath(obj, "items_results") ?? [];
    if (els.length > 0 && els[0] && "entryId" in els[0]) {
      const ignoredPrefixes = [
        "cursor-",
        "messageprompt-",
        "module-",
        "who-to-follow-",
      ];
      return els.filter(
        (x) => !ignoredPrefixes.some((prefix) => x.entryId?.startsWith(prefix)),
      );
    }
    return els;
  }

  async *#gqlItems(
    op,
    kv,
    { ft = {}, limit = -1, cursorType = "Bottom", toggles = null } = {},
  ) {
    const queue = op.split("/").pop();
    let cursor = null;
    let count = 0;
    let active = true;
    let emptyPages = 0;

    const variables = { ...kv };
    const features = { ...GQL_FEATURES, ...ft };
    const seen = new Set();

    const client = new QueueClient(this.#pool, queue, this.#debug, {
      proxy: this.#proxy,
    });

    try {
      await client.init?.();

      while (active) {
        if (cursor !== null) {
          variables.cursor = cursor;
        }

        const params = {
          variables,
          features,
          ...(toggles ? { fieldToggles: toggles } : {}),
        };

        const rep = await client.get(`${GQL_URL}/${op}`, {
          params: encodeParams(params),
        });
        if (!rep) {
          return;
        }

        const obj = typeof rep.json === "function" ? await rep.json() : rep;
        const entries = this.#extractEntries(obj);
        cursor = this.#getCursor(obj, cursorType);

        if (this.#isStalled(queue, entries, cursor, seen)) {
          logger.warning(`${queue} pagination stalled, stopping`);
          return;
        }

        const step = this.#checkPaginationEnd(
          rep,
          entries,
          cursor,
          count,
          limit,
        );
        count = step.total;
        active = step.active;

        if (!step.response) {
          if (cursor !== null) {
            emptyPages++;
            if (emptyPages >= 3) {
              logger.debug(
                `${queue} – ${emptyPages} empty pages in a row, stopping`,
              );
              return;
            }
            continue;
          }
          return;
        }

        emptyPages = 0;
        yield step.response;
      }
    } finally {
      await client.close?.();
    }
  }

  async #gqlItem(op, kv, { ft = {}, toggles = null } = {}) {
    const queue = op.split("/").pop();
    const client = new QueueClient(this.#pool, queue, this.#debug, {
      proxy: this.#proxy,
    });

    try {
      await client.init?.();
      const params = {
        variables: { ...kv },
        features: { ...GQL_FEATURES, ...ft },
        ...(toggles ? { fieldToggles: toggles } : {}),
      };

      return await client.get(`${GQL_URL}/${op}`, {
        params: encodeParams(params),
      });
    } finally {
      await client.close?.();
    }
  }

  // --- Search ---

  searchRaw(q, { limit = -1, kv = {} } = {}) {
    return this.#gqlItems(
      GQL_OPS.SearchTimeline,
      {
        rawQuery: q,
        count: 20,
        product: "Latest",
        querySource: "typed_query",
        ...kv,
      },
      { limit, toggles: { withArticleRichContentState: false } },
    );
  }

  search(q, { limit = -1, kv = {} } = {}) {
    return parsedPages(this.searchRaw(q, { kv }), parseTweets, { limit });
  }

  searchUser(q, { limit = -1, kv = {} } = {}) {
    return parsedPages(
      this.searchRaw(q, { kv: { product: "People", ...kv } }),
      parseUsers,
      { limit },
    );
  }

  // --- Users ---

  userByIdRaw(uid, { kv = {} } = {}) {
    return this.#gqlItem(
      GQL_OPS.UserByRestId,
      { userId: String(uid), withSafetyModeUserFields: true, ...kv },
      { ft: USER_PROFILE_FEATURES },
    );
  }

  async userById(uid, options) {
    const rep = await this.userByIdRaw(uid, options);
    return rep ? parseUserByResponse(rep) : null;
  }

  usersByIdsRaw(uids, { kv = {} } = {}) {
    return this.#gqlItem(
      GQL_OPS.UsersByRestIds,
      { userIds: uids.map(String), ...kv },
      {
        ft: {
          profile_label_improvements_pcf_label_in_post_enabled: true,
          responsive_web_profile_redirect_enabled: true,
          rweb_tipjar_consumption_enabled: false,
          verified_phone_label_enabled: false,
          responsive_web_graphql_timeline_navigation_enabled: true,
        },
      },
    );
  }

  async usersByIds(uids, options) {
    const rep = await this.usersByIdsRaw(uids, options);
    return rep ? parseUsersByIds(rep) : null;
  }

  userByLoginRaw(login, { kv = {} } = {}) {
    return this.#gqlItem(
      GQL_OPS.UserByScreenName,
      { screen_name: login, withSafetyModeUserFields: true, ...kv },
      { ft: USER_PROFILE_FEATURES },
    );
  }

  async userByLogin(login, options) {
    const rep = await this.userByLoginRaw(login, options);
    return rep ? parseUserByResponse(rep) : null;
  }

  userAboutRaw(username, { kv = {} } = {}) {
    return this.#gqlItem(
      GQL_OPS.AboutAccountQuery,
      { screenName: username, ...kv },
      { ft: { responsive_web_graphql_timeline_navigation_enabled: true } },
    );
  }

  async userAbout(username, options) {
    const rep = await this.userAboutRaw(username, options);
    return rep ? parseAbout(rep) : null;
  }

  // --- Tweets & Threads ---

  tweetDetailsRaw(twid, { kv = {} } = {}) {
    return this.#gqlItem(
      GQL_OPS.TweetDetail,
      {
        focalTweetId: String(twid),
        with_rux_injections: true,
        includePromotedContent: true,
        withCommunity: true,
        withQuickPromoteEligibilityTweetFields: true,
        withBirdwatchNotes: true,
        withVoice: true,
        withV2Timeline: true,
        ...kv,
      },
      { toggles: ARTICLE_FIELD_TOGGLES },
    );
  }

  async tweetDetails(twid, options) {
    const rep = await this.tweetDetailsRaw(twid, options);
    return rep ? parseTweet(rep, twid) : null;
  }

  tweetRepliesRaw(twid, { limit = -1, kv = {} } = {}) {
    return this.#gqlItems(
      GQL_OPS.TweetDetail,
      {
        focalTweetId: String(twid),
        referrer: "tweet",
        with_rux_injections: true,
        includePromotedContent: true,
        withCommunity: true,
        withQuickPromoteEligibilityTweetFields: true,
        withBirdwatchNotes: true,
        withVoice: true,
        withV2Timeline: true,
        ...kv,
      },
      { limit, cursorType: "ShowMoreThreads" },
    );
  }

  tweetReplies(twid, { limit = -1, kv = {} } = {}) {
    const targetId = String(twid);
    return parsedPages(this.tweetRepliesRaw(twid, { kv }), parseTweets, {
      limit,
      accept: (t) => t.inReplyToTweetId === targetId,
    });
  }

  tweetThreadRaw(twid, { limit = -1, kv = {} } = {}) {
    return this.#gqlItems(
      GQL_OPS.TweetDetail,
      {
        focalTweetId: String(twid),
        referrer: "profile",
        with_rux_injections: false,
        includePromotedContent: true,
        withCommunity: true,
        withQuickPromoteEligibilityTweetFields: true,
        withBirdwatchNotes: true,
        withVoice: true,
        withV2Timeline: true,
        ...kv,
      },
      {
        limit,
        ft: {
          rweb_video_screen_enabled: false,
          profile_label_improvements_pcf_label_in_post_enabled: true,
          responsive_web_grok_analyze_post_followups_enabled: true,
          responsive_web_grok_share_attachment_enabled: true,
          responsive_web_grok_show_grok_translated_post: false,
          responsive_web_grok_analysis_button_from_backend: true,
          responsive_web_grok_image_annotation_enabled: true,
        },
      },
    );
  }

  tweetThread(twid, { limit = -1, kv = {} } = {}) {
    const targetId = String(twid);
    return parsedPages(this.tweetThreadRaw(twid, { kv }), parseTweets, {
      limit,
      accept: (t) => t.conversationId === targetId,
    });
  }

  // --- Social Graph (Followers, Following, Subscriptions, Retweeters) ---

  followersRaw(uid, { limit = -1, kv = {} } = {}) {
    return this.#gqlItems(
      GQL_OPS.Followers,
      { userId: String(uid), count: 20, includePromotedContent: false, ...kv },
      {
        limit,
        ft: { responsive_web_twitter_article_notes_tab_enabled: false },
      },
    );
  }

  followers(uid, { limit = -1, kv = {} } = {}) {
    return parsedPages(this.followersRaw(uid, { kv }), parseUsers, { limit });
  }

  verifiedFollowersRaw(uid, { limit = -1, kv = {} } = {}) {
    return this.#gqlItems(
      GQL_OPS.BlueVerifiedFollowers,
      { userId: String(uid), count: 20, includePromotedContent: false, ...kv },
      { limit, ft: { responsive_web_twitter_article_notes_tab_enabled: true } },
    );
  }

  verifiedFollowers(uid, { limit = -1, kv = {} } = {}) {
    return parsedPages(this.verifiedFollowersRaw(uid, { kv }), parseUsers, {
      limit,
    });
  }

  followingRaw(uid, { limit = -1, kv = {} } = {}) {
    return this.#gqlItems(
      GQL_OPS.Following,
      { userId: String(uid), count: 20, includePromotedContent: false, ...kv },
      { limit },
    );
  }

  following(uid, { limit = -1, kv = {} } = {}) {
    return parsedPages(this.followingRaw(uid, { kv }), parseUsers, { limit });
  }

  subscriptionsRaw(uid, { limit = -1, kv = {} } = {}) {
    return this.#gqlItems(
      GQL_OPS.UserCreatorSubscriptions,
      { userId: String(uid), count: 20, includePromotedContent: false, ...kv },
      { limit },
    );
  }

  subscriptions(uid, { limit = -1, kv = {} } = {}) {
    return parsedPages(this.subscriptionsRaw(uid, { kv }), parseUsers, {
      limit,
    });
  }

  retweetersRaw(twid, { limit = -1, kv = {} } = {}) {
    return this.#gqlItems(
      GQL_OPS.Retweeters,
      { tweetId: String(twid), count: 20, includePromotedContent: true, ...kv },
      { limit },
    );
  }

  retweeters(twid, { limit = -1, kv = {} } = {}) {
    return parsedPages(this.retweetersRaw(twid, { kv }), parseUsers, { limit });
  }

  // --- User Timelines ---

  userTweetsRaw(uid, { limit = -1, kv = {} } = {}) {
    return this.#gqlItems(
      GQL_OPS.UserTweets,
      {
        userId: String(uid),
        count: 40,
        includePromotedContent: true,
        withQuickPromoteEligibilityTweetFields: true,
        withVoice: true,
        withV2Timeline: true,
        ...kv,
      },
      { limit },
    );
  }

  userTweets(uid, { limit = -1, kv = {} } = {}) {
    return parsedPages(this.userTweetsRaw(uid, { kv }), parseTweets, { limit });
  }

  userTweetsAndRepliesRaw(uid, { limit = -1, kv = {} } = {}) {
    return this.#gqlItems(
      GQL_OPS.UserTweetsAndReplies,
      {
        userId: String(uid),
        count: 40,
        includePromotedContent: true,
        withCommunity: true,
        withVoice: true,
        withV2Timeline: true,
        ...kv,
      },
      { limit },
    );
  }

  userTweetsAndReplies(uid, { limit = -1, kv = {} } = {}) {
    return parsedPages(this.userTweetsAndRepliesRaw(uid, { kv }), parseTweets, {
      limit,
    });
  }

  userMediaRaw(uid, { limit = -1, kv = {} } = {}) {
    return this.#gqlItems(
      GQL_OPS.UserMedia,
      {
        userId: String(uid),
        count: 40,
        includePromotedContent: false,
        withClientEventToken: false,
        withBirdwatchNotes: false,
        withVoice: true,
        withV2Timeline: true,
        ...kv,
      },
      { limit, toggles: { withArticlePlainText: false } },
    );
  }

  userMedia(uid, { limit = -1, kv = {} } = {}) {
    return parsedPages(this.userMediaRaw(uid, { kv }), parseTweets, {
      limit,
      accept: (t) =>
        Boolean(
          t.media &&
          (t.media.photos.length > 0 ||
            t.media.videos.length > 0 ||
            t.media.animated.length > 0),
        ),
    });
  }

  // --- Lists, Trends & Bookmarks ---

  listTimelineRaw(listId, { limit = -1, kv = {} } = {}) {
    return this.#gqlItems(
      GQL_OPS.ListLatestTweetsTimeline,
      { listId: String(listId), count: 20, ...kv },
      { limit, toggles: { withArticleRichContentState: false } },
    );
  }

  listTimeline(listId, { limit = -1, kv = {} } = {}) {
    return parsedPages(this.listTimelineRaw(listId, { kv }), parseTweets, {
      limit,
    });
  }

  listMembersRaw(listId, { limit = -1, kv = {} } = {}) {
    return this.#gqlItems(
      GQL_OPS.ListMembers,
      { listId: String(listId), count: 20, ...kv },
      { limit },
    );
  }

  listMembers(listId, { limit = -1, kv = {} } = {}) {
    return parsedPages(this.listMembersRaw(listId, { kv }), parseUsers, {
      limit,
    });
  }

  trendsRaw(trendId, { limit = -1, kv = {} } = {}) {
    const timelineId = TREND_IDS[trendId] ?? trendId;
    return this.#gqlItems(
      GQL_OPS.GenericTimelineById,
      {
        timelineId,
        count: 20,
        withQuickPromoteEligibilityTweetFields: true,
        ...kv,
      },
      { limit },
    );
  }

  trends(trendId, { limit = -1, kv = {} } = {}) {
    return parsedPages(this.trendsRaw(trendId, { kv }), parseTrends, { limit });
  }

  searchTrend(q, { limit = -1, kv = {} } = {}) {
    return parsedPages(
      this.searchRaw(q, { kv: { querySource: "trend_click", ...kv } }),
      parseTweets,
      { limit },
    );
  }

  bookmarksRaw({ limit = -1, kv = {} } = {}) {
    return this.#gqlItems(
      GQL_OPS.Bookmarks,
      {
        count: 20,
        includePromotedContent: false,
        withClientEventToken: false,
        withBirdwatchNotes: false,
        withVoice: true,
        withV2Timeline: true,
        ...kv,
      },
      { limit, ft: { graphql_timeline_v2_bookmark_timeline: true } },
    );
  }

  bookmarks({ limit = -1, kv = {} } = {}) {
    return parsedPages(this.bookmarksRaw({ kv }), parseTweets, { limit });
  }

  // --- Communities ---

  communityMembersRaw(communityId, { limit = -1, kv = {} } = {}) {
    return this.#gqlItems(
      GQL_OPS.membersSliceTimeline_Query,
      {
        communityId: String(communityId),
        count: 20,
        includePromotedContent: false,
        ...kv,
      },
      { limit },
    );
  }

  communityMembers(communityId, { limit = -1, kv = {} } = {}) {
    return parsedPages(
      this.communityMembersRaw(communityId, { kv }),
      parseUsers,
      { limit },
    );
  }

  communityModeratorsRaw(communityId, { limit = -1, kv = {} } = {}) {
    return this.#gqlItems(
      GQL_OPS.moderatorsSliceTimeline_Query,
      {
        communityId: String(communityId),
        count: 20,
        includePromotedContent: false,
        ...kv,
      },
      { limit },
    );
  }

  communityModerators(communityId, { limit = -1, kv = {} } = {}) {
    return parsedPages(
      this.communityModeratorsRaw(communityId, { kv }),
      parseUsers,
      { limit },
    );
  }

  communityTweetsRaw(communityId, { limit = -1, kv = {} } = {}) {
    return this.#gqlItems(
      GQL_OPS.CommunityTweetsTimeline,
      {
        communityId: String(communityId),
        count: 40,
        displayLocation: "Community",
        rankingMode: "Relevance",
        withCommunity: true,
        includePromotedContent: false,
        withQuickPromoteEligibilityTweetFields: true,
        withVoice: true,
        withV2Timeline: true,
        ...kv,
      },
      { limit },
    );
  }

  communityTweets(communityId, { limit = -1, kv = {} } = {}) {
    return parsedPages(
      this.communityTweetsRaw(communityId, { kv }),
      parseTweets,
      { limit },
    );
  }

  communityInfoRaw(communityId, { kv = {} } = {}) {
    return this.#gqlItem(
      GQL_OPS.CommunityQuery,
      { communityId: String(communityId), ...kv },
      {
        ft: {
          c9s_list_members_action_api_enabled: false,
          c9s_superc9s_indication_enabled: false,
        },
      },
    );
  }

  async communityInfo(communityId, options) {
    const rep = await this.communityInfoRaw(communityId, options);
    return rep ? parseCommunityByResponse(rep) : null;
  }
}
