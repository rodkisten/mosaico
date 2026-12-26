import { StudioLiveTheme } from "../uai-live-theme";
import {
  createRootRoute,
  HeadContent,
  Outlet,
  Scripts,
} from "@tanstack/react-router";
import "../app.css";

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "robots", content: "noindex,nofollow" },
      { title: "Mosaico Studio" },
    ],
  }),
  component: Root,
});

function Root() {
  return (
    <html lang="pt-BR" className="dark">
      <head>
        <HeadContent />
      </head>
      <body className="min-h-dvh bg-zinc-950 text-zinc-100">
        <StudioLiveTheme />

        <Outlet />
        <Scripts />
      </body>
    </html>
  );
}
