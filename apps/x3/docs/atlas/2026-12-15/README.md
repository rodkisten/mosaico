# X3 Atlas — 2026-12-15

Historical GraphQL contract discovery.

- Captured at: 2026-12-15T20:07:17.392Z
- Visited pages: 48
- Operations: 28
- Browser: Chrome 159
- Collector: Playwright 1.66.0

## Files

- `snapshot.json`: complete sanitized capture.
- `operations.json`: operation metadata and variables.
- `fields.json`: exhaustive observed field paths and types.
- `contracts/`: individual operation contracts.

## Limitations

- Observed schemas are not exhaustive API specifications.
- HTTP 429 responses occurred during discovery.
- Error envelopes may appear alongside successful contracts.
- Query IDs are historical and must not be hardcoded.
- Mutation support is not established by this capture.

## Operations

| Operation                          | Method | Query ID                 | Contracts |
| ---------------------------------- | ------ | ------------------------ | --------- |
| AudienceMenuCommunitiesQuery       | GET    | `LN1_2kNl4elvVxLqEERgFw` | 1         |
| earlyActiveUserRequestQuery        | GET    | `eF_trhdiASWp7e54EDSldQ` | 1         |
| exploreSidebarQuery                | GET    | `4OA5wg0cfvX7vRLuOXC_-g` | 1         |
| fetchNotificationBadgeCountsQuery  | GET    | `44jSdcLLVhIoTe3bkLZ_zA` | 1         |
| followersQuery                     | GET    | `77o2oeiwNucDwK9os3ZLpQ` | 1         |
| followingQuery                     | GET    | `WPEcyBXb9nEz2OZGoDPsyg` | 1         |
| genericTimelineQuery               | GET    | `v0qVfRKbIqAlVUTpG51lZw` | 1         |
| grokTabEducationQuery              | GET    | `4fWOBmgRzCRVRSQqYTtB0Q` | 1         |
| HomeLatestTimelineQuery            | POST   | `CVZvhREi2oL7lz6SZLrg-w` | 1         |
| listHoverCardBodyQuery             | GET    | `ZNHGabnYFBwMOfJjp6inGw` | 1         |
| listMembersQuery                   | GET    | `i07GYJnR1Rf4ZX1ApgXZpw` | 9         |
| listsManagementQuery               | GET    | `3WXu0Ab7894Hzi_RxXKNvg` | 1         |
| listSubscribersQuery               | GET    | `BqgsYDQ6__khkiw3depJzw` | 4         |
| NotificationsTimeline              | GET    | `BL1jLAvsL_XFJa4JB7dTPw` | 3         |
| relevantPeopleSidebarUsersQuery    | GET    | `GSXo-ojuDLWw-y4Q9SEicQ` | 3         |
| SearchByRawQuery                   | GET    | `JKJbDfeFWFa_bF1tWC3lag` | 12        |
| sportsRailScoresFollowsQuery       | GET    | `mCx0DCAbLUpUa-1C2RIl8A` | 1         |
| threadSidebarUsersQuery            | GET    | `L9b1ZxcR413MGhS1PeTZ6Q` | 1         |
| TweetDetail                        | GET    | `ihAVwY06tGsCRvmznoGmLQ` | 3         |
| usePremiumPaywallOnLoadMutation    | POST   | `r9rnGJU8tm-ScpuvCr7cLw` | 1         |
| UserByScreenName                   | GET    | `sKznjHvU34kb0N4nUs6PHw` | 12        |
| useReportNotificationsSeenMutation | POST   | `qjVBYvf1WsIVu0SsR3jW_Q` | 1         |
| userHoverCardBodyQuery             | GET    | `N4LoBm43gYyNF0YDrzNL9Q` | 5         |
| UserOriginalsTimeline              | GET    | `_zdBsNGUEaJro8iltDOEaQ` | 1         |
| UserSportsProfile                  | GET    | `2JTQ4N9GAl5P0eMTR9TD5Q` | 1         |
| UserVideoTimeline                  | GET    | `bo6YxvqIVVLkicR98OrFRQ` | 2         |
| videoPreferencesQuery              | GET    | `L01JfkMNREhjO68QT8uhkA` | 1         |
| whoToFollowListQuery               | GET    | `veV1d9uUf_g0PZeS3oQ06A` | 5         |
