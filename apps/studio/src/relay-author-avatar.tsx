"use client";

import { UserRound } from "lucide-react";
import { AuthorAvatar as SharedAuthorAvatar } from "../../../packages/shared-ui/src/avatar/author-avatar";

export function AuthorAvatar({ avatar }: { avatar: string | undefined }) {
  return <SharedAuthorAvatar src={avatar} Icon={UserRound} density="default" />;
}
