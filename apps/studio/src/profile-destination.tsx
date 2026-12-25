import { ChevronDown, ExternalLink, Smartphone } from "lucide-react";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { resolveXDestination } from "../../../packages/shared-ui/src/navigation/x-destination";
import { openXNative } from "./x-native-link";

type Profile = {
  username: string;
  name?: string;
};

export function ProfileDestination({ profile }: { profile: Profile }) {
  const target = resolveXDestination("@" + profile.username);
  const label = profile.name || profile.username;

  if (!target) {
    return <span className="block truncate font-medium">{label}</span>;
  }

  const app = target.app;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        type="button"
        aria-label={"Abrir perfil de " + profile.username}
        className="inline-flex max-w-full min-w-0 items-center gap-1 rounded text-left text-sm font-medium focus-visible:outline-2 focus-visible:outline-ring"
      >
        <span className="truncate">{label}</span>
        <ChevronDown className="size-3 shrink-0 text-muted-foreground" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start">
        <DropdownMenuItem
          className="min-h-10"
          onClick={() =>
            window.open(target.web, "_blank", "noopener,noreferrer")
          }
        >
          <ExternalLink className="size-4" />
          Abrir na web
        </DropdownMenuItem>
        {app && (
          <DropdownMenuItem
            className="min-h-10"
            onClick={() => openXNative(app, target.web)}
          >
            <Smartphone className="size-4" />
            Abrir no aplicativo
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
