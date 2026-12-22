# Relay Bot

Local Telegram Bot API staging scaffold. Use a reviewed image digest supporting TELEGRAM_LOCAL=1 and the configured volume. Inject TELEGRAM_API_ID and TELEGRAM_API_HASH through Infisical. Bind only to loopback. Validate with a separate test bot before migration. Never expose bot tokens or automatically resend uncertain deliveries.

Run docker compose config --quiet before starting. Production cutover requires draining the queue, cloud logOut, local getMe and controlled transport switch.
