import { useState, type ReactNode } from "react";
import { navigateNative } from "./native-navigation";

export function NativeLink({
  href,
  children,
  className,
}: {
  href: string;
  children: ReactNode;
  className?: string;
}) {
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  return (
    <>
      <a
        href={href}
        className={className}
        aria-busy={pending}
        onClick={(event) => {
          if (
            event.button !== 0 ||
            event.ctrlKey ||
            event.metaKey ||
            event.shiftKey ||
            event.altKey
          )
            return;

          event.preventDefault();
          if (pending) return;

          setError("");
          setPending(true);

          void navigateNative(href)
            .catch((error) => setError(String(error)))
            .finally(() => setPending(false));
        }}
      >
        {children}
      </a>
      {error && <small role="alert">{error}</small>}
    </>
  );
}
