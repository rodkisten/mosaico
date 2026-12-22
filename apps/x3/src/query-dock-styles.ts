import type { QueryComposerStyles } from "../../../packages/shared-ui/src/query/query-composer";
import type { QueryPillStyles } from "../../../packages/shared-ui/src/query/query-token-pill";
export const composerStyles: QueryComposerStyles = {
  "composer1": "xthree:flex xthree:justify-end xthree:gap-1",
  "composer2": "xthree:grid xthree:size-8 xthree:place-items-center xthree:rounded-md xthree:hover:bg-muted xthree:disabled:opacity-15",
  "composer3": "xthree:size-4",
  "composer4": "xthree:grid xthree:size-8 xthree:place-items-center xthree:rounded-md xthree:hover:bg-muted xthree:disabled:opacity-15",
  "composer5": "xthree:size-4",
  "composer6": "xthree:field-sizing-content xthree:min-h-12 xthree:w-full xthree:rounded-xl xthree:border xthree:bg-background xthree:p-2 xthree:font-mono xthree:!text-base",
  "composer7": "xthree:space-y-1",
  "composer8": "xthree:flex xthree:items-center xthree:justify-between xthree:gap-2",
  "composer9": "xthree:text-xs xthree:font-medium xthree:text-muted-foreground",
  "composer10": "xthree:flex xthree:items-center xthree:gap-1",
  "composer11": "xthree:rounded-lg xthree:px-2 xthree:py-1 xthree:text-xs xthree:text-muted-foreground xthree:hover:bg-muted",
  "composer12": "xthree:!h-auto xthree:!flex-col xthree:!items-stretch xthree:gap-2 xthree:!rounded-xl xthree:!border-border xthree:p-3 xthree:focus-within:border-ring",
  "composer13": "xthree:field-sizing-content xthree:min-h-12 xthree:w-full xthree:resize-none xthree:bg-transparent xthree:font-mono xthree:!text-base xthree:outline-none",
  "composer14": "xthree:flex xthree:min-h-12 xthree:flex-wrap xthree:items-center xthree:gap-1.5",
  "composer15": "xthree:rounded-full xthree:bg-muted xthree:px-2 xthree:py-1",
  "composer16": "xthree:rounded-md xthree:px-2 xthree:py-1 xthree:text-xs xthree:text-muted-foreground xthree:hover:bg-muted",
  "composer17": "xthree:mt-1 xthree:text-xs xthree:text-destructive",
  "composer18": "xthree:flex xthree:items-center xthree:justify-between xthree:gap-2 xthree:border-t xthree:pt-2 xthree:text-xs xthree:text-muted-foreground",
  "composer19": "xthree:flex xthree:items-center xthree:gap-2",
  "composer20": "xthree:rounded xthree:px-2 xthree:py-1 xthree:hover:bg-muted xthree:disabled:opacity-30",
  "composer21": "xthree:rounded xthree:px-2 xthree:py-1 xthree:hover:bg-muted xthree:disabled:opacity-30",
  "composerInput": "xthree:min-w-24 xthree:flex-1 xthree:bg-transparent xthree:!text-base xthree:outline-none",
  "composerError": "xthree:text-destructive"
};
export const pillStyles: QueryPillStyles = {
  "pill1": "xthree:px-2 xthree:py-1 xthree:text-xs xthree:text-muted-foreground",
  "pill2": "xthree:ml-auto xthree:size-4",
  "pill3": "xthree:max-h-64 xthree:w-56 xthree:overflow-y-auto",
  "pill4": "xthree:truncate",
  "pill5": "xthree:rounded-md xthree:border xthree:border-border xthree:px-2 xthree:py-1 xthree:text-xs xthree:font-semibold xthree:text-muted-foreground xthree:hover:bg-muted",
  "pill6": "xthree:flex xthree:min-w-0 xthree:items-center xthree:gap-1",
  "pill7": "xthree:truncate",
  "pill8": "xthree:size-3 xthree:shrink-0 xthree:opacity-50",
  "pill9": "xthree:w-56",
  "pill10": "xthree:px-2 xthree:py-1 xthree:text-xs xthree:text-muted-foreground",
  "pill11": "xthree:text-emerald-500",
  "pill12": "xthree:ml-auto xthree:size-4 xthree:text-emerald-500",
  "pill13": "xthree:text-red-500",
  "pill14": "xthree:ml-auto xthree:size-4 xthree:text-red-500",
  "pill15": "xthree:my-1 xthree:border-t",
  "pill16": "xthree:grid xthree:size-6 xthree:shrink-0 xthree:place-items-center xthree:rounded xthree:hover:bg-background",
  "pillIconPositive": "xthree:text-emerald-500",
  "pillIconNegative": "xthree:text-red-500",
  "pillIconBase": "xthree:size-4 xthree:shrink-0",
  "pillFavorite": "xthree:fill-current"
};
export function getPillClass(meta: {operator:boolean;negative:boolean;hashtag:boolean;mention:boolean;account:unknown;listMatch:unknown;filter:boolean}) {
 return "xthree:inline-flex xthree:max-w-full xthree:items-center xthree:gap-1 xthree:rounded-md xthree:px-1.5 xthree:py-0.5 xthree:text-xs " + (meta.operator ? "xthree:text-muted-foreground" : meta.negative ? "xthree:border xthree:border-dashed xthree:border-red-500/30 xthree:text-red-400" : meta.hashtag ? "xthree:bg-emerald-500/10 xthree:text-emerald-300" : "xthree:bg-white/10");
}
