import { cva } from "class-variance-authority";

export function tokenKind(token: string) {
  if (/^-|^NOT$/i.test(token)) return "negation";
  if (/^(AND|OR)$/i.test(token)) return "operator";
  if (token.startsWith('"')) return "quoted";
  if (token.startsWith("#")) return "hashtag";
  if (/^[@$]/.test(token)) return "reference";
  if (/^\w+:/.test(token)) return "filter";
  if (/^[()]$/.test(token)) return "group";
  return "plain";
}

export const searchTokenVariants = cva("", {
  variants: {
    kind: {
      negation: "text-red-400",
      operator: "text-purple-400",
      quoted: "text-green-400",
      hashtag: "text-sky-400",
      reference: "text-amber-400",
      filter: "text-blue-400",
      group: "text-violet-400",
      plain: "text-inherit",
    },
    severity: {
      none: "",
      error: "underline decoration-wavy decoration-red-400",
      warning: "underline decoration-wavy decoration-amber-400",
    },
  },
  defaultVariants: {
    kind: "plain",
    severity: "none",
  },
});
